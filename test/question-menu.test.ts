// Question answering criteria 1, 1a and 1b (design/concepts/question-answering.md), against menus
// read from Terminal on Claude Code 2.1.337, cut down to the menu itself.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseMenu } from "../server.ts";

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
