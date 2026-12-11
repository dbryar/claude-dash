// Question answering criteria 1, 1a and 1b (design/concepts/question-answering.md), against menus
// read from Terminal, cut down to the menu itself. CAPTURED_ON records the Claude Code version each
// screen came from; the supported range's two ends must each have screens (design/README.md).
import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseMenu, SUPPORTED, cmpVersion, support } from "../server.ts";

const CAPTURED_ON: Record<string, string> = {
  "v327-q1": "2.1.327", "v327-q2": "2.1.327", "v327-review": "2.1.327",
  multi: "2.1.337", preview: "2.1.337", "question-gutter": "2.1.337", "review-gutter": "2.1.337", "typed-long": "2.1.337",
  "named-session": "2.1.337",
  "v339-single": "2.1.345", "v339-type-row": "2.1.345", "v339-multi-q1": "2.1.345", "v339-multi-q2": "2.1.345", "v339-review": "2.1.345",
};

const screen = (name: string) => readFileSync(join(import.meta.dir, "screens", `${name}.txt`), "utf8");

test("preview layout: options from the left column, the preview on the highlighted option, no free text", () => {
  const m = parseMenu(screen("preview"));
  expect(m).toMatchObject({ kind: "question", question: "Which layout?", multi: false, cursor: 1, freeText: false });
  if (m?.kind !== "question") throw 0;
  expect(m.options.map((o) => o.label)).toEqual(["Grid", "List"]);
  expect(m.options.every((o) => o.description === undefined)).toBe(true);
  expect(m.options[0].preview).toBe(
    "+------+ +------+ +------+\n| card | | card | | card |\n+------+ +------+ +------+\n| card | | card | | card |\n+------+ +------+ +------+");
  expect(m.options[1].preview).toBeUndefined();
});

test("text typed into the Type something row is `typed`, not an option", () => {
  const m = parseMenu(screen("typed-long"));
  if (m?.kind !== "question") throw new Error("no menu");
  expect(m.options.map((o) => o.label)).toEqual(["Red", "Blue"]);
  expect(m.freeText).toBe(true);
  expect(m.cursor).toBe(3);
  expect(m.typed).toBe("A deep forest green, like the colour of pine needles after rain, but slightly muted so it does not clash with the badges");
});

test("a multi-line question loses its gutter; the placeholder row is free text with nothing typed", () => {
  const m = parseMenu(screen("question-gutter"));
  if (m?.kind !== "question") throw new Error("no menu");
  expect(m.question).toBe("Which colour should the cards use? This sets the accent for every card on the board.");
  expect(m.options).toEqual([
    { label: "Red", description: "Red accent on every card." },
    { label: "Blue", description: "Blue accent on every card." },
  ]);
  expect(m.freeText).toBe(true);
  expect(m.typed).toBeUndefined();
});

test("multiple choice: ticks read, Type something row left out", () => {
  const m = parseMenu(screen("multi"));
  if (m?.kind !== "question") throw new Error("no menu");
  expect(m.multi).toBe(true);
  expect(m.cursor).toBe(2);
  expect(m.options).toEqual([
    { label: "Icons", description: "Show icons on cards", ticked: true },
    { label: "Badges", description: "Show status badges", ticked: false },
  ]);
});

test("review: questions drawn with a gutter and wrapped answers are all listed", () => {
  expect(parseMenu(screen("review-gutter"))).toEqual({
    kind: "review",
    tabs: [{ title: "Colour", done: true }, { title: "Size", done: true }, { title: "Sort", done: true }],
    answers: [
      { question: "Which colour should the cards use? This sets the accent for every card on the board.",
        answer: "A deep forest green, like the colour of pine needles after rain, but slightly muted so it does not clash with the badges" },
      { question: "When the board has more than twenty sessions open at once and the window is narrow, which card size should it fall back to so that the waiting column stays readable without scrolling sideways?",
        answer: "medium" },
      { question: "Which sort order?", answer: "Newest" },
    ],
    unanswered: false,
    onSubmit: true,
  });
});

// From Claude Code 2.1.339 the menu is drawn without ☐/☒ tabs, indented by two spaces, with a new
// footer and review screen. Read from Terminal on 2.1.345.
test("2.1.339 layout: a single question is read, the free-text row left out", () => {
  expect(parseMenu(screen("v339-single"))).toEqual({
    kind: "question", tabs: [{ title: "Colour", done: false }], question: "Which colour do you prefer for the test?",
    multi: false, cursor: 1, freeText: true,
    options: [{ label: "Red", description: "A warm colour" }, { label: "Blue", description: "A cool colour" }],
  });
});

test("2.1.339 layout: the highlight on the free-text row, with nothing typed", () => {
  const m = parseMenu(screen("v339-type-row"));
  if (m?.kind !== "question") throw new Error("no menu");
  expect(m.cursor).toBe(3);
  expect(m.typed).toBeUndefined();
  expect(m.options.map((o) => o.label)).toEqual(["Red", "Blue"]);
});

test("2.1.339 layout: several questions list their tabs", () => {
  const m = parseMenu(screen("v339-multi-q1"));
  expect(m).toMatchObject({ kind: "question", question: "Pick a size", multi: false, cursor: 1,
    tabs: [{ title: "Size", done: false }, { title: "Extras", done: false }] });
});

test("2.1.339 layout: multiple choice reads ticks; a tab with a tick counts as answered", () => {
  expect(parseMenu(screen("v339-multi-q2"))).toEqual({
    kind: "question", tabs: [{ title: "Size", done: true }, { title: "Extras", done: true }],
    question: "Pick any extras", multi: true, cursor: 1, freeText: true,
    options: [
      { label: "Lid", description: "Keeps it closed", ticked: true },
      { label: "Strap", description: "For carrying", ticked: false },
      { label: "Label", description: "Shows the name", ticked: false },
    ],
  });
});

test("2.1.339 layout: the review lists each tab's answer", () => {
  expect(parseMenu(screen("v339-review"))).toEqual({
    kind: "review", tabs: [{ title: "Size", done: true }, { title: "Extras", done: true }],
    answers: [{ question: "Size", answer: "Small" }, { question: "Extras", answer: "Lid, Label" }],
    unanswered: false, onSubmit: true,
  });
});

test("a named session's name rule under the menu does not hide the menu", () => {
  const m = parseMenu(screen("named-session"));
  if (m?.kind !== "question") throw new Error("no menu");
  expect(m.tabs.map((t) => t.title)).toEqual(["Colour", "Size", "Lid"]);
  expect(m.options.map((o) => o.label)).toEqual(["Blue (Recommended)", "Red", "Grey"]);
  expect(m).toMatchObject({ cursor: 1, freeText: true, multi: false });
});

test("every screen records its version, and both ends of the supported range have screens", () => {
  const files = readdirSync(join(import.meta.dir, "screens")).filter((f) => f.endsWith(".txt")).map((f) => f.slice(0, -4));
  expect(files.sort()).toEqual(Object.keys(CAPTURED_ON).sort());
  const versions = Object.values(CAPTURED_ON);
  expect(versions).toContain(SUPPORTED.questions);
  expect(versions).toContain(SUPPORTED.tested);
  for (const v of versions) expect(support(v)).toBeUndefined();
  for (const f of files) expect(parseMenu(screen(f))).toBeDefined();
});

test("versions compare numerically and are placed against the supported range", () => {
  expect(cmpVersion("2.1.99", "2.1.100")).toBeLessThan(0);
  expect(cmpVersion("2.1.345", "2.1.345")).toBe(0);
  expect(support("2.1.219")).toBe("older");
  expect(support(SUPPORTED.min)).toBeUndefined();
  expect(support(SUPPORTED.tested)).toBeUndefined();
  expect(support("2.1.346")).toBe("newer");
  expect(support("3.0.0")).toBe("newer");
  expect(support(undefined)).toBeUndefined();
  expect(support("dev")).toBeUndefined();
});

test("Claude Code 2.1.327: single choice, multi-select with Submit row, and the review", () => {
  const q1 = parseMenu(screen("v327-q1"));
  expect(q1).toMatchObject({ kind: "question", question: "Which colour would you like?", multi: false, cursor: 1, freeText: true });
  if (q1?.kind !== "question") throw 0;
  expect(q1.options.map((o) => o.label)).toEqual(["Red", "Blue"]);
  const q2 = parseMenu(screen("v327-q2"));
  expect(q2).toMatchObject({ kind: "question", question: "Which extras would you like?", multi: true, cursor: 1 });
  if (q2?.kind !== "question") throw 0;
  expect(q2.options).toEqual([
    { label: "Lid", description: "Add a lid", ticked: false },
    { label: "Strap", description: "Add a strap", ticked: false },
  ]);
  expect(q2.tabs).toEqual([{ title: "Colour", done: true }, { title: "Extras", done: false }]);
  expect(parseMenu(screen("v327-review"))).toEqual({
    kind: "review", tabs: [{ title: "Colour", done: true }, { title: "Extras", done: true }],
    answers: [{ question: "Which colour would you like?", answer: "Blue" }, { question: "Which extras would you like?", answer: "Lid, Strap" }],
    unanswered: false, onSubmit: true,
  });
});
