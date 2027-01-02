import { Fragment } from "react";
import { descriptionBlocks, type Inline } from "@/lib/description-text";

// Descripción con formato (lib/description-text.ts): títulos, negritas y
// listas.
export function ProductDescription({ text }: { text: string }) {
  return (
    <div id="descripcion-producto" className="flex flex-col gap-3 text-[17px] leading-[26px]">
      {descriptionBlocks(text).map((block, i) => {
        if (block.kind === "heading") {
          return (
            <h3 key={i} className="break-words text-[20px] font-bold leading-6 [&:not(:first-child)]:mt-3">
              <Parts parts={block.text} />
            </h3>
          );
        }
        if (block.kind === "paragraph") {
          return (
            <p key={i} className="break-words">
              <Parts parts={block.text} />
            </p>
          );
        }
        const List = block.ordered ? "ol" : "ul";
        return (
          <List key={i} className="flex flex-col gap-2.5">
            {block.items.map((item, j) => (
              <li key={j} className="flex gap-3">
                {block.ordered ? (
                  <span className="w-5 flex-shrink-0 text-right font-bold tabular-nums">{j + 1}.</span>
                ) : (
                  <span aria-hidden="true" className="mt-[9px] h-2 w-2 flex-shrink-0 rounded-full bg-pdp-caramel" />
                )}
                <span className="min-w-0 break-words">
                  <Parts parts={item} />
                </span>
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}

function Parts({ parts }: { parts: Inline[] }) {
  return parts.map((p, i) =>
    p.bold ? <strong key={i} className="font-bold">{p.text}</strong> : p.italic ? <em key={i}>{p.text}</em> : <Fragment key={i}>{p.text}</Fragment>
  );
}
