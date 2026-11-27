# Research notes

Why spec-oracle is built the way it is. Not needed at runtime: skills carry their own references.

## LLM-written tests confirm what the code does

- Konstantinou, Degiovanni, Papadakis: LLM assertions are "more likely to produce oracles that match actual behaviour" than expected behaviour, the same bias as EvoSuite. Meaningful names in test and code help. https://arxiv.org/abs/2410.21136
- Huang et al.: when the code under test is wrong, generated tests show "a 47% worse bug detection rate"; with correct code, accuracy rises 57% and bug detection 24%. https://arxiv.org/abs/2409.09464
- Mathews, Nagappan: Copilot, CoverAgent and CoverUp on real buggy code. Because the tools' oracles are "designed to pass", they end up "validating bugs in the generated test suite and rejecting bug-revealing tests." https://arxiv.org/abs/2412.14137
  - Structural consequence: any "generate, run, keep what passes, fix the failures" loop turns current behaviour, bugs included, into the expected behaviour. Hence: spec first, isolated author, red before green, locked tests.
- Meta TestGen-LLM (FSE'24) discards failing tests by design; it is a regression-hardening tool, not a bug finder. https://arxiv.org/abs/2402.09171

## Size of the problem in practice

- "All Smoke, No Alarm": 86,156 test patches in agent-authored PRs (Codex, Copilot, Devin, Cursor, Claude Code); 80.2% had weak or no oracle signal. https://arxiv.org/abs/2606.18168
- BlindSpotEval: happy-path bias; boundary coverage for null / negative / empty arguments 34.8% / 23.8% / 38.8%; "coverage alone does not establish oracle correctness." https://arxiv.org/abs/2610.32548
- Molinelli et al. (ASE'25): LLM oracles 43% mutation score vs 45% for human ones. https://homes.cs.washington.edu/~mernst/pubs/neurosymbolic-oracles-ase2025.pdf
- Test smells in LLM tests: Assertion Roulette in 23.8–61.3% of LLM JUnit tests (https://arxiv.org/pdf/2305.00418); Magic Number Test and Assertion Roulette most common (https://arxiv.org/abs/2410.10628).
- Vendor data (weigh accordingly): of 1,000 AI-written tests audited, 9.6% useful, 22.4% over-mocked, 22.8% redundant; agents that wrote their own tests succeeded 65.3% vs 66.2% without. https://stackoverflow.blog/2026/11/13/your-coding-agent-shouldn-t-grade-its-own-homework/
- Practitioner catalog of failure modes (tautologies, re-implementing the function inside the test, mocking everything): https://www.michaelbromley.co.uk/blog/the-problem-with-your-ai-tests/

## Mutation guidance works in industry

- Meta ACH (FSE'25): concern-specific mutants, LLM writes tests that kill survivors; 9,095 mutants, 571 tests, 73% accepted by engineers; 277 of those would have been discarded under a line-coverage criterion. LLM equivalence detector 0.95/0.96 with simple preprocessing. https://arxiv.org/abs/2501.12862, https://engineering.fb.com/2025/09/30/security/llms-are-the-key-to-mutation-testing-and-better-compliance/
- MuTAP: survivors fed back into the prompt, 93.57% mutation score on synthetic bugs. https://arxiv.org/abs/2308.16557
- MutGen: 89.5% on HumanEval-Java. https://arxiv.org/html/2506.02954v2
- Google: mutation testing on changed lines only, survivors shown in code review; suppression heuristics cut unproductive mutants from 85% to 11%. https://research.google/pubs/pub50658/, https://arxiv.org/pdf/2102.11378

spec-oracle's twist: survivors go to an auditor who may read code and are translated into behavioral gaps, so the mutation loop never leaks implementation into the test author.

## Test design

- Khorikov, *Unit Testing: Principles, Practices, and Patterns*: four pillars (protection against regressions, resistance to refactoring, fast feedback, maintainability); managed vs unmanaged dependencies; mock only unmanaged out-of-process dependencies. https://livebook.manning.com/book/unit-testing/chapter-4, https://enterprisecraftsmanship.com/posts/when-to-mock/
- Testing implementation details: https://kentcdodds.com/blog/testing-implementation-details; Testing Library query priority: https://testing-library.com/docs/queries/about/
- Change-detector tests: https://testing.googleblog.com/2015/01/testing-on-toilet-change-detector-tests.html
- Test pyramid: https://martinfowler.com/articles/practical-test-pyramid.html; Software Engineering at Google, ch. 12–13: https://abseil.io/resources/swe-book/html/ch12.html
- Test smell catalog: https://testsmells.org/pages/testsmells.html

## Runners and tools

- Playwright best practices (locators, web-first assertions, isolation): https://playwright.dev/docs/best-practices; ARIA snapshots: https://playwright.dev/docs/aria-snapshots; lint rules: https://github.com/mskelton/eslint-plugin-playwright
- Vitest mocking, reporters, performance: https://vitest.dev/guide/mocking, https://vitest.dev/guide/reporters, https://vitest.dev/guide/improving-performance; lint rules: https://github.com/vitest-dev/eslint-plugin-vitest; Vue: https://vuejs.org/guide/scaling-up/testing, https://pinia.vuejs.org/cookbook/testing.html
- StrykerJS: https://stryker-mutator.io/docs/stryker-js/vitest-runner/, https://stryker-mutator.io/docs/stryker-js/incremental/, report schema: https://github.com/stryker-mutator/mutation-testing-elements/tree/master/packages/report-schema, metrics: https://stryker-mutator.io/docs/mutation-testing-elements/mutant-states-and-metrics/
- PHPUnit configuration and risky tests: https://docs.phpunit.de/en/12.0/configuration.html, https://docs.phpunit.de/en/12.0/risky-tests.html; Pest mutation: https://pestphp.com/docs/mutation-testing; Infection: https://infection.github.io/guide/command-line-options.html; PHPStan PHPUnit rules: https://github.com/phpstan/phpstan-phpunit
- Laravel testing and fakes: https://laravel.com/docs/12.x/testing, https://laravel.com/docs/12.x/mocking, https://laravel.com/docs/12.x/http-client; Symfony: https://symfony.com/doc/current/testing.html, https://github.com/dmaicher/doctrine-test-bundle, https://symfony.com/bundles/ZenstruckFoundryBundle/current/index.html
- pytest-django: https://pytest-django.readthedocs.io/en/latest/database.html; DRF testing: https://www.django-rest-framework.org/api-guide/testing/; mutmut: https://mutmut.readthedocs.io/en/latest/; cosmic-ray: https://cosmic-ray.readthedocs.io/en/latest/how-tos/filters.html; ruff PT rules: https://docs.astral.sh/ruff/rules/#flake8-pytest-style-pt; respx: https://lundberg.github.io/respx/guide/; responses: https://github.com/getsentry/responses; time-machine: https://time-machine.readthedocs.io/en/latest/usage.html; hypothesis: https://hypothesis.readthedocs.io/en/latest/reference/api.html

## Spec stores and agent harnesses

- spec-kit: https://github.com/github/spec-kit
- Claude Code skills, subagents, hooks, plugins: https://code.claude.com/docs/en/skills, https://code.claude.com/docs/en/sub-agents, https://code.claude.com/docs/en/hooks, https://code.claude.com/docs/en/plugins/manifest-reference.md
