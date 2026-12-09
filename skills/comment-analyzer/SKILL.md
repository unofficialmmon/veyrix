---
name: comment-analyzer
description: Review changed code comments and docstrings against the implementation before handoff. Use for a read-only check of factual accuracy, missing constraints, and comments likely to become stale.
---

Use [Anthropic's original review criteria](UPSTREAM_AGENT.md) on the requested files or diff. For each discrepancy, cite the comment and the implementation that supports the finding. If the evidence is missing, say what you could not verify. Suggest corrections without editing the code or comments.

This Veyrix entrypoint uses the upstream agent definition as a reference. It does not register an agent, select a model, or authorize delegation.
