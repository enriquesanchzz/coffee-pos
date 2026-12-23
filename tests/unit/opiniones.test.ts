import { test } from "node:test";
import assert from "node:assert/strict";
import {
  initialReviewStatus,
  parseSurveyInput,
  ratingSummary,
  reviewAuthorName,
  SurveyInputError,
} from "../../lib/reviews-shared";

test("valida la encuesta", () => {
  const ok = parseSurveyInput(
    {
      rating: 4,
      comment: "  Llegó   rápido ",
      products: [
        { productId: "a", rating: 5, comment: "" },
        { productId: "a", rating: 1 },
        { productId: "x", rating: 5 },
        { productId: "b", rating: 0 },
        { productId: "c", rating: "3", comment: "Talla chica" },
      ],
    },
    ["a", "b", "c"]
  );
  assert.deepEqual(ok, {
    rating: 4,
    comment: "Llegó rápido",
    products: [
      { productId: "a", rating: 5, comment: null },
      { productId: "c", rating: 3, comment: "Talla chica" },
    ],
  });
  assert.throws(() => parseSurveyInput({ rating: 6 }, []), SurveyInputError);
  assert.throws(() => parseSurveyInput({ rating: 2.5 }, []), SurveyInputError);
  assert.throws(() => parseSurveyInput({ rating: 5, comment: "x".repeat(501) }, []), SurveyInputError);
});

test("nombre público y publicación", () => {
  assert.equal(reviewAuthorName("ana garcía lópez"), "Ana G.");
  assert.equal(reviewAuthorName("Beto"), "Beto");
  assert.equal(reviewAuthorName("  "), "Cliente");
  assert.equal(initialReviewStatus(null), "PUBLICADA");
  assert.equal(initialReviewStatus("Muy buena"), "PENDIENTE");
});

test("resumen de estrellas", () => {
  const s = ratingSummary([5, 4, 5, 3]);
  assert.equal(s.count, 4);
  assert.equal(s.average, 4.3);
  assert.deepEqual(s.byStar.map((b) => b.count), [2, 1, 1, 0, 0]);
  assert.equal(ratingSummary([]).average, null);
});
