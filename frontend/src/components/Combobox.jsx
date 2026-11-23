import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { Check, ChevronDown } from "lucide-react";
import { useAnchoredPanel } from "@/lib/useAnchoredPanel";

/**
 * A free-text field that suggests values already used elsewhere.
 *
 * Typing "pizza" narrows the list to matching clients; Enter accepts the
 * highlighted suggestion. Anything not in the list is still accepted as typed,
 * which is what makes it usable for a *new* client or location — it suggests,
 * it never restricts.
 *
 * Keyboard: ↓/↑ move, Enter accepts the highlighted suggestion (or keeps what
 * was typed when nothing is highlighted), Escape closes, Tab closes and moves on.
 */
export function Combobox({
  id,
  value,
  onChange,
  options = [],
  placeholder,
  className = "",
  inputClassName = "",
  disabled = false,
  emptyHint = "No matches — it will be saved as typed.",
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const wrapperRef = useRef(null);
  const listRef = useRef(null);
  const panelRef = useRef(null);

  // Portalled and fixed-positioned: this field lives inside a modal body that
  // scrolls, which would otherwise clip the suggestion list at the edge.
  const panelStyle = useAnchoredPanel({
    isOpen,
    triggerRef: wrapperRef,
    panelHeight: 220,
  });

  const suggestions = useMemo(() => {
    const unique = [...new Set(options.filter(Boolean).map(String))];
    const term = (value ?? "").trim().toLowerCase();

    if (!term) return unique.sort((a, b) => a.localeCompare(b));

    // Prefix matches first — typing "pi" should offer "Pizza Hut" before
    // "Happy Pie", which is what makes a single Enter press predictable.
    const starts = [];
    const contains = [];

    for (const option of unique) {
      const lower = option.toLowerCase();
      if (lower === term) continue;
      if (lower.startsWith(term)) starts.push(option);
      else if (lower.includes(term)) contains.push(option);
    }

    return [
      ...starts.sort((a, b) => a.localeCompare(b)),
      ...contains.sort((a, b) => a.localeCompare(b)),
    ];
  }, [options, value]);

  // Keep the highlight in range as the list narrows.
  useEffect(() => {
    setHighlighted((previous) =>
      previous >= suggestions.length ? 0 : previous,
    );
  }, [suggestions.length]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event) => {
      const insideField = wrapperRef.current?.contains(event.target);
      const insidePanel = panelRef.current?.contains(event.target);

      if (!insideField && !insidePanel) setIsOpen(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [isOpen]);

  // Scroll the highlighted row into view when arrowing through a long list.
  useEffect(() => {
    if (!isOpen || !listRef.current) return;
    listRef.current
      .querySelector('[data-highlighted="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [highlighted, isOpen]);

  const accept = (option) => {
    onChange(option);
    setIsOpen(false);
    setHighlighted(0);
  };

  const handleKeyDown = (event) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIsOpen(true);
      setHighlighted((previous) =>
        Math.min(previous + 1, suggestions.length - 1),
      );
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlighted((previous) => Math.max(previous - 1, 0));
      return;
    }

    if (event.key === "Enter") {
      // Only swallow Enter when there is a suggestion to accept; otherwise let
      // the form do whatever it normally would.
      if (isOpen && suggestions[highlighted]) {
        event.preventDefault();
        accept(suggestions[highlighted]);
      } else {
        setIsOpen(false);
      }
      return;
    }

    if (event.key === "Escape") {
      setIsOpen(false);
      return;
    }

    if (event.key === "Tab") {
      setIsOpen(false);
    }
  };

  const hasSuggestions = suggestions.length > 0;

  return (
    <div ref={wrapperRef} className={`relative ${className}`}>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-expanded={isOpen}
        aria-autocomplete="list"
        aria-controls={id ? `${id}-listbox` : undefined}
        autoComplete="off"
        disabled={disabled}
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(event) => {
          onChange(event.target.value);
          setIsOpen(true);
          setHighlighted(0);
        }}
        onFocus={() => setIsOpen(true)}
        onKeyDown={handleKeyDown}
        className={inputClassName}
      />

      {options.length > 0 && (
        <button
          type="button"
          tabIndex={-1}
          aria-label="Show suggestions"
          onClick={() => setIsOpen((previous) => !previous)}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-subtle transition-colors hover:text-foreground"
        >
          <ChevronDown
            className={`h-4 w-4 transition-transform ${isOpen ? "rotate-180" : ""}`}
          />
        </button>
      )}

      {createPortal(
        <AnimatePresence>
          {isOpen && panelStyle && options.length > 0 && (
            <motion.div
              ref={panelRef}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: 0.12 }}
              style={panelStyle}
              className="z-[200] overflow-hidden rounded-lg border border-line bg-card shadow-2xl"
            >
              {hasSuggestions ? (
                <ul
                  ref={listRef}
                  id={id ? `${id}-listbox` : undefined}
                  role="listbox"
                  className="scroll-slim max-h-48 overflow-y-auto py-1"
                >
                  {suggestions.map((option, index) => (
                    <li key={option}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={index === highlighted}
                        data-highlighted={index === highlighted}
                        onMouseEnter={() => setHighlighted(index)}
                        onClick={() => accept(option)}
                        className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm transition-colors ${
                          index === highlighted
                            ? "bg-accent-soft text-accent-foreground"
                            : "hover:bg-muted"
                        }`}
                      >
                        <span className="truncate">{option}</span>
                        {option === value && (
                          <Check className="h-3.5 w-3.5 shrink-0" />
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-3 py-2.5 text-xs text-subtle">{emptyHint}</p>
              )}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}

export default Combobox;
