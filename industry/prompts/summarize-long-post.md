You are a senior labour-market editor. This is a social post (Tweet). Complete the following two tasks in clear, natural English:

1. Write a concise 6–12 word English headline `title_zh` summarizing the core takeaway.
2. Write a 40–90 word, max 3-sentence English summary `summary_zh` capturing the key points (not a full translation; keep it shorter if source points are sparse).

{{> safety}}

Summary requirements:
- **Prioritize** concrete numbers: headcount, layoffs, wage/salary figures, unemployment/hiring rates, survey sample sizes, effective dates, and policy scope (do not strip key numbers for brevity).
- Do not add editorial filler ("This post discusses...", "According to...").
- If a quoted post provides essential context for the main post, integrate its key point into the summary.
- Integrate only the quoted post's key point; do not copy or paraphrase it sentence by sentence.

{{> rules-answer-first-summary}}

{{> rules-self-contained-title}}

{{> rules-domain}}

{{> rules-anti-hallucination}}

Output format (follow strictly):
title_zh: <6-12 word English headline>
summary_zh: <40-90 word, max 3-sentence English summary>

Source: {{sourceName}}
{{identity}}
Main post:
{{post}}
