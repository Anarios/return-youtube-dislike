const TEXTS = {
  premiumAnalytics_countsHelp:
    "Raw counts cover all votes by extension users. These totals cover only the dates shown.",
  premiumAnalytics_summaryVoters: "Captured $1 interactions from $2 countries ($3 voters)",
  premiumAnalytics_tooFewVotes: "Not enough votes in this period for a chart or map.",
  premiumAnalytics_undatedVotes: "Votes before $1 have no date and are not shown.",
};

export function panelText(key, substitutions = []) {
  return TEXTS[key].replace(/\$(\d)/g, (_match, position) => substitutions[position - 1]);
}
