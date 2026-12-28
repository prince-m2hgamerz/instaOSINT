import React from "react";
import { tokenizeInstagramText } from "../utils/format";

interface RichTextProps {
  text: string;
  onSelectUsername: (username: string) => void;
}

export const RichText: React.FC<RichTextProps> = ({ text, onSelectUsername }) => {
  const tokens = tokenizeInstagramText(text);
  return (
    <>
      {tokens.map((tok, index) => {
        if (tok.type === "mention") {
          const handle = tok.value.slice(1).replace(/\.+$/, "");
          return (
            <button
              key={index}
              type="button"
              className="ig-inline-link"
              onClick={(e) => {
                e.stopPropagation();
                if (handle) onSelectUsername(handle);
              }}
              title={`Inspect @${handle}`}
            >
              {tok.value}
            </button>
          );
        }
        if (tok.type === "hashtag") {
          const tag = tok.value.slice(1);
          return (
            <a
              key={index}
              className="ig-inline-link"
              href={`https://www.instagram.com/explore/tags/${encodeURIComponent(tag)}/`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {tok.value}
            </a>
          );
        }
        if (tok.type === "url") {
          return (
            <a
              key={index}
              className="ig-inline-link"
              href={tok.value}
              target="_blank"
              rel="noopener noreferrer"
            >
              {tok.value}
            </a>
          );
        }
        return <React.Fragment key={index}>{tok.value}</React.Fragment>;
      })}
    </>
  );
};
