"use client";

import { useRef, useState } from "react";
import Link from "@/components/ui/app-link";
import { Search, X } from "lucide-react";
import { DOCUMENT_SEARCH_MAX_QUERY_LENGTH } from "@/lib/document-search-query";
import { cn } from "@/lib/utils";
import { Input } from "./input";

/** 검색 범위와 GET 주소는 각 목록이 정한다. 검색어를 지울 때 입력을 다시 만들지 않아 초점을 유지한다. */
export function DocumentSearchInput({
  id, name, label, placeholder, query, clearHref, className,
}: {
  id: string;
  name: string;
  label: string;
  placeholder: string;
  query: string;
  clearHref: string;
  className: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(query);
  const [previous, setPrevious] = useState(query);
  if (query !== previous) {
    setPrevious(query);
    setValue(query);
  }

  return (
    <div className={cn("relative flex min-w-0 flex-1 items-center md:flex-none", className)}>
      <label htmlFor={id} className="sr-only">{label}</label>
      <Search className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground md:left-2.5 md:size-3.5" strokeWidth={1.8} aria-hidden="true" />
      <Input
        ref={input}
        id={id}
        name={name}
        type="search"
        enterKeyHint="search"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        maxLength={DOCUMENT_SEARCH_MAX_QUERY_LENGTH}
        placeholder={placeholder}
        aria-describedby={`${id}-scope`}
        className={cn("pl-10 md:h-8 md:pl-8 md:text-ui [&::-webkit-search-cancel-button]:hidden", (value || query) && "pr-11 md:fine-hover:pr-8")}
      />
      {value || query ? (
        <Link
          href={clearHref}
          prefetch={false}
          scroll={false}
          aria-label="검색어 지우기"
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
            setValue("");
            input.current?.focus();
            // 아직 제출하지 않은 검색어만 있다면 화면은 바꾸지 않는다.
            if (!query) event.preventDefault();
          }}
          className="absolute right-0 flex size-11 items-center justify-center rounded-md text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:fine-hover:size-8"
        >
          <X className="size-4" strokeWidth={1.8} aria-hidden="true" />
        </Link>
      ) : null}
    </div>
  );
}
