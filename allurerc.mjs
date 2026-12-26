export default {
  name: "LabourLens — Unified Quality & Security Gate",
  output: "./allure-report",
  historyPath: process.env.ALLURE_HISTORY_PATH || "./allure-history/history.jsonl",
  plugins: {
    awesome: {
      options: {
        reportLanguage: "en",
        groupBy: ["epic", "feature", "story"],
      },
    },
  },
  qualityGate: {
    rules: [
      {
        maxFailures: 0,
        minTestsCount: Number(process.env.ALLURE_MIN_TESTS_COUNT || 5),
      },
    ],
  },
};
