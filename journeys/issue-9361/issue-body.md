# Appears resolved on master: `python_helper_sympy` invalid-variable check was slightly broken

**Upstream issue:** [`PrairieLearn/PrairieLearn#9361`](https://github.com/PrairieLearn/PrairieLearn/issues/9361) (still open upstream, but fixed in `master`)

## Summary
The sympy invalid-variable check relied on a monkey-patched, untyped `node.parent` attribute, and a separate `CheckVariables` visitor raised `HasInvalidVariableError` — but `HasInvalidSymbolError` always fired first on the same input, making the variable-error path effectively dead code. **Resolved on current `master`.**

## Resolution (proof)
Fixed by [#9363](https://github.com/PrairieLearn/PrairieLearn/pull/9363) (commit `d0e88b903`, confirmed an ancestor of `origin/master`) — exactly the cleanup the reporter suggested. The visitors were unified into `CheckAST`, `is_name_of_function` now reads an explicit, type-safe parent map, and the redundant check was retired (`HasInvalidSymbolError` is the single source of truth for an unknown symbol):

```python
# apps/prairielearn/python/prairielearn/sympy_utils.py:416
def is_name_of_function(self, node: ast.AST) -> bool:  # uses self.__parents[id(node)], not node.parent
```

`HasInvalidVariableError` is now a deprecated/unused stub, raised nowhere.

## Regression coverage
This was verified empirically (sympy 1.14.0): `is_name_of_function` flags only the callee across `Symbol('y')`/`sin(x)`/`f(g(x))`, and undeclared names raise `HasInvalidSymbolError` (never the deprecated class). Existing `sympy_utils_test.py::test_invalid_variable` already encodes the corrected behavior (11 passed on the relevant selection).

## Suggested action
Close #9361 as resolved by #9363.

*(Out of scope: `convert_string_to_sympy("foo(x)", ["x"])` still reports the unknown function with a caret on a letter inside `foo` rather than naming `foo` — a separate error-message-quality issue present on both old and current code.)*

---
*Filed on a fork as a close-suggestion with reproducible proof; upstream untouched. Investigated with Claude Code via a PrairieLearn debug harness.*
