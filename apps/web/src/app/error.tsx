"use client";

/** Shown when a page cannot be made, for example because the API does not answer. */
export default function ErrorPage() {
  return (
    <main className="app grid min-h-svh place-items-center bg-[#e9eefb] p-4">
      <div role="alert" className="panel w-full max-w-xl p-8 sm:p-12">
        <h1 className="text-title">This page could not be opened</h1>
        <p className="mt-2 text-soft">
          Something is wrong on our side. Your work is safe. Please try again in
          a moment.
        </p>
        <button
          type="button"
          className="btn btn-ink mt-7"
          onClick={() => location.reload()}
        >
          Try again
        </button>
      </div>
    </main>
  );
}
