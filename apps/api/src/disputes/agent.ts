import {
  HumanMessage,
  SystemMessage,
  ToolMessage,
  type AIMessage,
  type BaseMessage,
} from "@langchain/core/messages";
import { Annotation, END, START, StateGraph } from "@langchain/langgraph";
import { PostgresSaver } from "@langchain/langgraph-checkpoint-postgres";
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from "@nestjs/common";
import { chat, PATIENCE } from "../ai";
import { Db } from "../db";
import { env } from "../env";
import type { DisputeEvent } from "../queue";
import { RULES, taskFor } from "./agent-prompt";
import { handInTools, lookUpTools } from "./agent-tools";
import { gatherFacts, type Facts } from "./facts";
import { judge, type Outcome } from "./judge";
import { fallback } from "./template-email";

/** Thinking steps for one event. A run that needs more falls back to the plain email. */
const MAX_STEPS = 8;

/** Messages are added to the conversation, except when a new event starts a fresh one. */
type NewMessages = BaseMessage[] | { restart: BaseMessage[] };
const addMessages = (old: BaseMessage[], added: NewMessages) =>
  Array.isArray(added) ? [...old, ...added] : added.restart;

/** What the agent remembers between its steps. It is saved after every step. */
const State = Annotation.Root({
  disputeId: Annotation<string>,
  event: Annotation<DisputeEvent>,
  steps: Annotation<number>,
  outcome: Annotation<Outcome | null>,
  messages: Annotation<BaseMessage[], NewMessages>({
    reducer: addMessages,
    default: () => [],
  }),
});
type State = typeof State.State;

@Injectable()
export class DisputeAgent implements OnModuleInit, OnApplicationShutdown {
  private log = new Logger("Agent");
  private saver = PostgresSaver.fromConnString(env.DATABASE_URL, {
    schema: "agent",
  });

  constructor(@Inject(Db) private db: Db) {}

  onModuleInit() {
    return this.saver.setup();
  }

  onApplicationShutdown() {
    return this.saver.end();
  }

  /** Works on one event until there is a result. A run cut off half way carries on from its last finished step. */
  async run(disputeId: string, event: DisputeEvent): Promise<Outcome> {
    const graph = this.buildGraph(disputeId);
    const config = {
      configurable: { thread_id: disputeId },
      recursionLimit: MAX_STEPS * 2 + 6,
    };

    const saved = await graph.getState(config);
    const { event: savedEvent, outcome } = saved.values as Partial<State>;
    const isSameEvent = savedEvent?.eventId === event.eventId;
    const isUnfinished = saved.next.length > 0;
    if (isSameEvent && !isUnfinished && outcome) return outcome;

    // null means "carry on from where you stopped"
    const input = isSameEvent && isUnfinished ? null : { disputeId, event };
    const end = await graph.invoke(input, config);
    return end.outcome!;
  }

  /** prepare → think → act → think → act … until `act` has an outcome, or the steps run out. */
  private buildGraph(disputeId: string) {
    // The claim cannot change while the agent works on it, so one read is enough for the whole run.
    let facts: Promise<Facts> | undefined;
    const loadFacts = () => (facts ??= gatherFacts(this.db, disputeId));

    const afterAct = ({ outcome, steps }: State) => {
      if (outcome) return END;
      return steps >= MAX_STEPS ? "fall_back" : "think";
    };

    return new StateGraph(State)
      .addNode("prepare", async (state) =>
        this.prepare(state, await loadFacts()),
      )
      .addNode("think", async (state) => this.think(state, await loadFacts()))
      .addNode("act", async (state) => this.act(state, await loadFacts()))
      .addNode("fall_back", async (state) =>
        this.fallBack(state, await loadFacts()),
      )
      .addEdge(START, "prepare")
      .addEdge("prepare", "think")
      .addEdge("think", "act")
      .addConditionalEdges("act", afterAct, [END, "think", "fall_back"])
      .addEdge("fall_back", END)
      .compile({ checkpointer: this.saver });
  }

  /** Starts a fresh conversation about this event. */
  private prepare({ event }: State, facts: Facts) {
    const messages = [
      new SystemMessage(RULES),
      new HumanMessage(taskFor(event, facts)),
    ];
    return { messages: { restart: messages }, steps: 0, outcome: null };
  }

  /** The AI chooses the next tool. */
  private async think({ messages, event, steps }: State, facts: Facts) {
    const tools = [...lookUpTools(this.db, facts), ...handInTools(event)];
    const model = chat().bindTools(tools, { tool_choice: "any" });
    const answer = await model.invoke(messages, PATIENCE);
    return { messages: [answer], steps: steps + 1 };
  }

  /** Code runs the chosen tools. Work that is handed in is judged here. */
  private async act({ messages, event }: State, facts: Facts) {
    const calls = (messages.at(-1) as AIMessage).tool_calls ?? [];
    if (!calls.length) {
      const reminder = new HumanMessage("Finish by calling a hand-in tool.");
      return { messages: [reminder] };
    }

    const lookUps = lookUpTools(this.db, facts);
    const results: BaseMessage[] = [];
    for (const call of calls) {
      const lookUp = lookUps.find((tool) => tool.name === call.name);
      const result = lookUp
        ? await lookUp
            .invoke(call.args)
            .then(String)
            .catch(() => "That lookup failed. Check the arguments.")
        : judge(call.name, call.args, facts, event);
      if (typeof result !== "string") return { outcome: result, messages: [] };

      results.push(
        new ToolMessage({
          tool_call_id: call.id ?? call.name,
          name: call.name,
          content: result,
        }),
      );
    }
    return { messages: results };
  }

  private fallBack({ event }: State, facts: Facts) {
    this.log.warn(
      `No accepted answer for ${event.type}. Using the plain email`,
    );
    return { outcome: fallback(facts, event) };
  }

  /** Deletes everything the agent remembers about a dispute. */
  forget(disputeId: string) {
    return this.saver.deleteThread(disputeId);
  }
}
