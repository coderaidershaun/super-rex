---
name: rex-code-tests-contract-seams
description: >
  Hard rules for Rust contract seam tests: real impls on both sides of a module
  interface, in tests/contract/. Catches refactor breakage at module boundaries.
when_to_use: >
  Use when you test module-to-module interactions, refactor a seam, or define a
  new module interface, or user asks "test the boundary", "this seam keeps
  breaking", "interaction between modules".
metadata:
  kind: rule
  category: testing
  claims:
    artefact: [contract-test]
  placement: full
  scope: { writes_code: [true] }
  not_when: "The task writes no code."
  intents:
    - test the interface between two modules
    - test a module boundary that keeps breaking
    - define a new module interface
  files:
    - { path: examples.md, role: topic, when: "you write a contract test and want its shape" }
  open_when:
    - { skill: rex-code-tdd, file: mocking.md, when: "a test crosses to an outside API or database, depends on time or randomness, or crosses the file system" }
    - { skill: rex-code-tests-unit-testing, when: "you compare the test lanes" }
---

# Rust Contract Seam Tests — Hard Rules

Other language: apply intent of each rule in idiom of that language. IF language lacks Rust feature that a rule relies on, THEN obey gap skill of that language: skill for what Rust gives by default and that language does not.

These rules HARD. No compromise.

Sister skills:
- `rex-code-tests-unit-testing` — pure fn scaffold (deletable)
- `rex-code-tests-integration-testing` — outside world
- `rex-code-tests-fitness-functions` — immortal invariants
- `rex-code-philosophy` — locality
- `rex-code-improve-codebase-architecture` — what is a seam, deepening
- `rex-code-ergonomics`, `rex-code-error-writing`, `rex-code-commenting`

## Iron rule

**Test seam. Not impls on either side.**

Seam = stable module-to-module interface inside codebase. Contract test = "if A calls B this way, B promises this shape back." Catch = refactor of A or B breaks promise → loud failure.

## What is a seam

- Stable interface between two modules
- Examples in this domain: `OrderBook → Strategy`, `Strategy → Risk`, `Risk → Executor`, `MarketData → OrderBook`
- BOTH sides = real impls in binary. Not external. Not mocked.
- Contract = method signature + error variants + ordering guarantees + invariants that seam promised

IF interface unstable, THEN too early for contract test. Wait for shape (per philosophy).

## Where contract tests live

```
tests/
└── contract/
    ├── main.rs            # test target `contract`. Only `mod` lines.
    ├── orderbook_to_strategy.rs
    └── strategy_to_risk.rs
```

Cargo gotcha: each `.rs` directly under `tests/` = own test target. Each `tests/<folder>/main.rs` = own test target too. Files beside `main.rs` = modules of that target.

`tests/contract/main.rs`:
```rust
mod orderbook_to_strategy;
mod strategy_to_risk;
```

Run: `cargo test --test contract`.

- [ ] No `tests/contract.rs`. No `tests/contract/mod.rs`. IF both exist, THEN build fails with `error[E0761]`.

## Use real impls. Stub only outside.

- Real `OrderBook`. Real `Strategy`. They are the seam.
- Stub network, clock, FS — anything OUTSIDE codebase.
- IF you use `mockall` on module that you own, THEN wrong tool. Use real one.

IF you write a contract test and want its shape, THEN read `rex-code-tests-contract-seams/examples.md`: real impls vs mocked impl, and one full test file.

## What contract tests catch

- Method signature change (caller breaks)
- Error variant added/removed (caller match no longer exhaustive)
- Ordering guarantee broken (events delivered out of order)
- Invariant that seam promised (e.g., "subscriber gets snapshot before any update")
- New required parameter

IF contract test breaks under refactor, THEN seam shifts. Decide: update contract or revert refactor.

## Pattern: one test per outcome shape

For each cross-module call, write tests that cover:

- Happy path (Ok variant)
- Each `Err` variant that seam can return
- Boundary: empty input, max input, concurrent calls
- Invariants under load (ordering, idempotency)

Not exhaustive coverage. Coverage of *contract*, not *impl*.

## Distinct from siblings

Contract = module ↔ module, real impls. Mocks: no. Outside world: no (stub outside).
Table of all four lanes: `rex-code-tests-unit-testing/SKILL.md`, section Distinct from siblings.

IF you mock module that codebase owns, THEN switch to real impl. You contract-test.
IF you mock network, THEN stub it (unit/contract) or hit it real (integration).

## Checklist

- [ ] Test lives in `tests/contract/<seam_name>.rs`, with a `mod <seam_name>;` line in `tests/contract/main.rs`
- [ ] Both sides of seam = real impls (not mocks)
- [ ] Outside world (network, clock, FS): stub, no real hit
- [ ] One test per outcome shape (Ok + each Err variant + boundary)
- [ ] Asserts *contract* (signatures, ordering, errors), not impl details
- [ ] Test name describes contract clause that test proves
- [ ] Test matches expected `Err` explicitly with `matches!` or destructure (per `rex-code-error-writing`)

IF any fail, THEN fix before push.
