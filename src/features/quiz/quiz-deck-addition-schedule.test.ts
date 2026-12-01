import { describe, expect, it } from "vitest";
import {
  isQuizDeckAdditionScheduled,
  QUIZ_DECK_ADDITION_SCHEDULE_STORAGE_KEY,
} from "@/features/quiz/quiz-deck-addition-schedule";

describe("quiz deck-addition cadence", () => {
  it("schedules every second completed quiz, starting with quiz 2", () => {
    const storage = window.sessionStorage;
    storage.removeItem(QUIZ_DECK_ADDITION_SCHEDULE_STORAGE_KEY);
    const scheduled = Array.from({ length: 8 }, (_, index) =>
      isQuizDeckAdditionScheduled(`quiz-${index + 1}`, storage),
    );

    expect(scheduled).toEqual([false, true, false, true, false, true, false, true]);
    expect(isQuizDeckAdditionScheduled("quiz-8", storage)).toBe(true);
  });

  it("keeps the same schedule decision when a quiz result is reopened", () => {
    const storage = window.sessionStorage;
    storage.removeItem(QUIZ_DECK_ADDITION_SCHEDULE_STORAGE_KEY);

    expect(isQuizDeckAdditionScheduled("quiz-1", storage)).toBe(false);
    expect(isQuizDeckAdditionScheduled("quiz-1", storage)).toBe(false);
    expect(isQuizDeckAdditionScheduled("quiz-2", storage)).toBe(true);
    expect(isQuizDeckAdditionScheduled("quiz-2", storage)).toBe(true);
  });

  it("fails safely when session storage is unavailable", () => {
    const storage = {
      getItem: () => { throw new Error("blocked"); },
      setItem: () => { throw new Error("blocked"); },
    };

    expect(isQuizDeckAdditionScheduled("quiz-1", storage)).toBe(false);
    expect(isQuizDeckAdditionScheduled("quiz-2", storage)).toBe(false);
  });
});
