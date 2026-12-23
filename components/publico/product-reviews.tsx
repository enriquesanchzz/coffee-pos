import type { ProductReviewsView } from "@/lib/reviews";
import { starsText } from "@/lib/reviews-shared";
import { formatDate } from "@/lib/time";
import { StarsShow } from "./star-rating";

// Opiniones publicadas de un producto, en su ficha (lib/reviews.ts).
export function ProductReviews({ reviews }: { reviews: ProductReviewsView }) {
  if (reviews.count === 0 || reviews.average === null) return null;
  return (
    <section aria-labelledby="opiniones-titulo" className="mt-10 flex flex-col gap-4" data-testid="opiniones">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h2 id="opiniones-titulo" className="text-xl font-semibold">
          Opiniones
        </h2>
        <span className="flex items-center gap-2 text-sm">
          <StarsShow value={reviews.average} />
          <span>
            <span className="sr-only">{starsText(reviews.average)}, </span>
            <span aria-hidden="true">{reviews.average.toLocaleString("es-MX", { maximumFractionDigits: 1 })} · </span>
            {reviews.count === 1 ? "1 opinión" : `${reviews.count} opiniones`} de clientes que lo compraron
          </span>
        </span>
      </div>
      {reviews.latest.length > 0 && (
        <ul className="flex flex-col gap-3">
          {reviews.latest.map((r) => (
            <li key={r.id} className="flex flex-col gap-1 rounded-[18px] bg-pdp-surface p-4 text-sm">
              <div className="flex flex-wrap items-center gap-x-2">
                <StarsShow value={r.rating} />
                <span className="sr-only">{starsText(r.rating)}</span>
                <span className="font-medium">{r.authorName}</span>
                <span className="text-pdp-text-2">· {formatDate(r.createdAt)}</span>
              </div>
              <p>{r.comment}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
