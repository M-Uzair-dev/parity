/**
 * Scores the AI on made-up contracts and vendor replies whose right answers are known.
 * pnpm --filter api eval contracts | unseen | replies [numbers, such as 6,9]. Calls are spaced out to stay inside the free tier.
 */
import "reflect-metadata";
import { CONTRACTS } from "./lib/contracts";
import { scoreContracts } from "./lib/score-contracts";
import { scoreReplies } from "./lib/score-replies";

const [what, numbers] = process.argv.slice(2);

switch (what) {
  case "contracts":
    await scoreContracts(CONTRACTS.filter((contract) => !contract.unseen));
    break;
  case "unseen":
    await scoreContracts(CONTRACTS.filter((contract) => contract.unseen));
    break;
  case "replies":
    await scoreReplies(numbers?.split(",").map(Number));
    break;
  default:
    console.log("Choose one: contracts, unseen or replies");
}
