import type { SampleTracePreset } from "./trace-types";

export const SAMPLE_TRACE_PRESETS: SampleTracePreset[] = [
  {
    id: "binary-search-stall",
    title: "Binary Search Pointer Stall",
    subtitle: "loop-bound / repeating state",
    code: `def binary_search(nums, target):
    left = 0
    right = len(nums) - 1
    while left < right:
        mid = (left + right) // 2
        if nums[mid] == target:
            return mid
        elif nums[mid] < target:
            left = mid
        else:
            right = mid - 1
    return -1

print(binary_search([2, 5, 8, 12, 16], 16))`,
    trace: {
      trace_id: "trc_8f3a19c2",
      status: "ok",
      language: "python",
      nodes: [
        {
          id: "n1",
          type: "execution",
          line: 1,
          label: "Trace Entry (Line 1)",
          summary: "Initializes left=0, right=4 across 5 sorted elements.",
          severity: "info",
          position: { x: 40, y: 90 },
        },
        {
          id: "n2",
          type: "checkpoint",
          line: 4,
          label: "Loop Condition (Line 4)",
          summary:
            "What happens when left == right and that single remaining element equals target?",
          severity: "warning",
          position: { x: 340, y: 20 },
        },
        {
          id: "n3",
          type: "misconception",
          line: 9,
          label: "Infinite Loop / State Stall (Line 9)",
          summary:
            "At line 9, left is updated while state is (left=3, right=4, mid=3). Does the search interval shrink on the next iteration?",
          severity: "error",
          position: { x: 340, y: 200 },
        },
        {
          id: "n4",
          type: "execution",
          line: 12,
          label: "Unreachable Return (Line 12)",
          summary:
            "Execution never reaches line 12 for target=16 because the preceding loop does not terminate.",
          severity: "error",
          position: { x: 660, y: 110 },
        },
      ],
      edges: [
        {
          id: "e1-2",
          source: "n1",
          target: "n2",
          animated: false,
          label: "enter loop",
        },
        {
          id: "e2-3",
          source: "n2",
          target: "n3",
          animated: true,
          label: "state repeats",
        },
        {
          id: "e3-4",
          source: "n3",
          target: "n4",
          animated: true,
          label: "never reached",
        },
      ],
      gate_checks: [
        {
          id: "syntax",
          label: "Python AST Syntax Valid",
          status: "pass",
          message: "Parsed 14 lines with zero syntax errors.",
        },
        {
          id: "anchors",
          label: "Misconception Anchors Linked",
          status: "pass",
          message: "4 trace nodes anchored across lines 1, 4, 9, 12.",
        },
        {
          id: "budget",
          label: "Sandbox Step & Token Budget",
          status: "warn",
          message: "Halted after 501 steps due to repeating loop state.",
        },
      ],
    },
  },
  {
    id: "builtin-type-shadowing",
    title: "Built-in Type Shadowing",
    subtitle: "silent semantic bug: returns list instead of list_",
    code: `def even_number(nums):
    list_ = []
    for i in nums:
        if i % 2 == 0:
            list_.append(i)
    return list

print(even_number([2, 5, 8, 12, 16]))`,
    trace: {
      trace_id: "trc_4b9e71d0",
      status: "ok",
      language: "python",
      nodes: [
        {
          id: "n1",
          type: "execution",
          line: 1,
          label: "Trace Entry (Line 1)",
          summary: "Execution began at line 1.",
          severity: "info",
          position: { x: 40, y: 90 },
        },
        {
          id: "n2",
          type: "misconception",
          line: 6,
          label: "Built-in Returned Instead of Value (Line 6)",
          summary:
            "Function 'even_number' returned the built-in 'list' (<class 'list'>) instead of a computed value. Given the local variables in scope (list_=[2, 8, 12, 16]), which variable did you intend to return?",
          severity: "warning",
          position: { x: 360, y: 90 },
        },
      ],
      edges: [
        {
          id: "e1-2",
          source: "n1",
          target: "n2",
          animated: true,
          label: "returned list",
        },
      ],
      gate_checks: [
        {
          id: "syntax",
          label: "Python AST Syntax Valid",
          status: "pass",
          message: "Parsed 8 lines cleanly.",
        },
        {
          id: "anchors",
          label: "Misconception Anchors Linked",
          status: "warn",
          message:
            "Semantic anomaly on line 6: 'even_number' returned built-in 'list' instead of a local variable.",
        },
        {
          id: "budget",
          label: "Sandbox Step & Token Budget",
          status: "pass",
          message: "Executed within 500-step limit.",
        },
      ],
    },
  },
  {
    id: "strict-redundancy-check",
    title: "Strict Redundancy Check",
    subtitle: "unused import, no-op if/elif/else, redundant bool, self-assign, unreachable",
    code: `import math

def demo(nums):
    unused_val = 42
    unused_val = unused_val
    result = []
    for i in nums:
        if (i % 2 == 0) == True:
            result.append(i)
            pass
        elif i % 2 != 0:
            pass
        else:
            pass
    return result
    x = 10

print(demo([1, 2, 3, 4]))`,
    trace: {
      trace_id: "trc_91c2a7e4",
      status: "ok",
      language: "python",
      nodes: [
        {
          id: "n1",
          type: "execution",
          line: 1,
          label: "Trace Entry (Line 1)",
          summary: "Execution began at line 1.",
          severity: "info",
          position: { x: 40, y: 90 },
        },
        {
          id: "n2",
          type: "checkpoint",
          line: 15,
          label: "Execution Completed (Line 15)",
          summary:
            "Finished execution with result=[2, 4]. Does the final state match your expected output for all edge cases?",
          severity: "success",
          position: { x: 360, y: 40 },
        },
        {
          id: "n3",
          type: "checkpoint",
          line: 1,
          label: "Unused Import 'math' (Line 1)",
          summary:
            "'math' is imported on line 1 but never referenced. Does removing it change how this code executes?",
          severity: "info",
          position: { x: 360, y: 210 },
        },
      ],
      edges: [
        {
          id: "e1-2",
          source: "n1",
          target: "n2",
          animated: false,
          label: "completed",
        },
        {
          id: "e1-3",
          source: "n1",
          target: "n3",
          animated: false,
          label: "unused import",
        },
      ],
      gate_checks: [
        {
          id: "syntax",
          label: "Python AST Syntax Valid",
          status: "pass",
          message: "Parsed 18 lines cleanly.",
        },
        {
          id: "anchors",
          label: "Misconception Anchors Linked",
          status: "pass",
          message: "Click Analyze or Dry-Run Gate to run full redundancy inspection.",
        },
        {
          id: "budget",
          label: "Sandbox Step & Token Budget",
          status: "pass",
          message: "Within 500-step limit.",
        },
      ],
    },
  },
  {
    id: "restricted-import-os",
    title: "Restricted Import (os)",
    subtitle: "sandbox allowlist guardrail",
    code: `import os

def even_number(nums):
    list_ = []
    for i in nums:
        if i % 2 == 0:
            list_.append(i)
    return list_

print(even_number([2, 5, 8, 12, 16]))`,
    trace: {
      trace_id: "trc_6d02f8a1",
      status: "error",
      language: "python",
      nodes: [
        {
          id: "n1",
          type: "misconception",
          line: 1,
          label: "Restricted Module: os",
          summary:
            "You cannot use the 'os' module in the SocraticTrace sandbox. Can you express this logic using standard Python data structures or an allowed stdlib module?",
          severity: "error",
          position: { x: 80, y: 100 },
        },
      ],
      edges: [],
      gate_checks: [
        {
          id: "syntax",
          label: "Python AST Syntax Valid",
          status: "pass",
          message: "Parsed 10 lines cleanly.",
        },
        {
          id: "anchors",
          label: "Misconception Anchors Linked",
          status: "warn",
          message: "Blocked unsafe operation on line 1.",
        },
        {
          id: "budget",
          label: "Sandbox Step & Token Budget",
          status: "fail",
          message: "Execution halted by sandbox security policy.",
        },
      ],
    },
  },
];
