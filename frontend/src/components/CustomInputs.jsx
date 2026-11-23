import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Calendar as CalendarIcon,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
} from "lucide-react";
import { useAnchoredPanel } from "@/lib/useAnchoredPanel";

const FIELD_CLASS =
  "w-full rounded-lg border border-line bg-input px-3 py-2 text-sm transition-colors " +
  "flex items-center gap-2 text-left hover:bg-muted";

const FIELD_OPEN_CLASS = "border-primary ring-2 ring-primary/20 bg-input";

/* ========================================================================== */
/* Searchable dropdown                                                        */
/* ========================================================================== */

export const SearchableSelect = ({
  label,
  options,
  value,
  onChange,
  placeholder = "Select…",
  disabled,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const wrapperRef = useRef(null);
  const triggerRef = useRef(null);
  const panelRef = useRef(null);

  // Fixed positioning, so the list is never clipped by a modal it sits inside.
  const panelStyle = useAnchoredPanel({ isOpen, triggerRef, panelHeight: 280 });

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event) => {
      const insideTrigger = wrapperRef.current?.contains(event.target);
      const insidePanel = panelRef.current?.contains(event.target);

      if (!insideTrigger && !insidePanel) setIsOpen(false);
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") setIsOpen(false);
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const filteredOptions = useMemo(
    () =>
      (options ?? []).filter((option) =>
        String(option.label).toLowerCase().includes(searchTerm.toLowerCase()),
      ),
    [options, searchTerm],
  );

  const selectedLabel =
    (options ?? []).find((option) => option.value === value)?.label ?? "";

  return (
    <div className="space-y-1.5" ref={wrapperRef}>
      {label && <label className="eyebrow block">{label}</label>}

      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          onClick={() => !disabled && setIsOpen((previous) => !previous)}
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          className={`${FIELD_CLASS} justify-between ${isOpen ? FIELD_OPEN_CLASS : ""} ${
            disabled ? "cursor-not-allowed opacity-50" : ""
          }`}
        >
          <span
            className={`truncate ${value ? "font-medium text-foreground" : "text-subtle"}`}
          >
            {value ? selectedLabel : placeholder}
          </span>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-subtle transition-transform ${
              isOpen ? "rotate-180" : ""
            }`}
          />
        </button>

        {/* Portalled to <body>: a panel left inside the modal is painted
            within the modal's stacking context, so it ends up behind sibling
            fields no matter how high its z-index is — and `position: fixed`
            is measured against any transformed ancestor rather than the
            viewport. A portal escapes both. */}
        {createPortal(
          <AnimatePresence>
            {isOpen && panelStyle && (
              <motion.div
                ref={panelRef}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 4 }}
                transition={{ duration: 0.14 }}
                role="listbox"
                style={panelStyle}
                className="z-[200] flex flex-col overflow-hidden rounded-lg border border-line bg-card shadow-2xl"
              >
                <div className="shrink-0 border-b border-line bg-card p-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
                    <input
                      type="text"
                      autoFocus
                      value={searchTerm}
                      onChange={(event) => setSearchTerm(event.target.value)}
                      placeholder="Search…"
                      className="w-full rounded-md border border-line bg-muted py-1.5 pl-8 pr-2 text-xs focus:border-primary focus:outline-none"
                    />
                  </div>
                </div>

                <div className="scroll-slim min-h-0 flex-1 overflow-y-auto">
                  {filteredOptions.length > 0 ? (
                    filteredOptions.map((option) => (
                      <button
                        type="button"
                        key={option.value}
                        role="option"
                        aria-selected={option.value === value}
                        onClick={() => {
                          onChange(option.value);
                          setIsOpen(false);
                          setSearchTerm("");
                        }}
                        className={`flex w-full items-center justify-between px-3 py-2 text-left text-sm transition-colors ${
                          option.value === value
                            ? "bg-accent-soft font-medium text-accent-foreground"
                            : "hover:bg-muted"
                        }`}
                      >
                        <span className="truncate">{option.label}</span>
                        {option.value === value && (
                          <Check className="h-3.5 w-3.5 shrink-0" />
                        )}
                      </button>
                    ))
                  ) : (
                    <p className="p-3 text-center text-xs text-subtle">
                      No results found
                    </p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
      </div>
    </div>
  );
};

/* ========================================================================== */
/* Date picker                                                                */
/* ========================================================================== */

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

/** The calendar's natural height, used to decide whether to flip it upward. */
const CALENDAR_HEIGHT = 330;
const CALENDAR_WIDTH = 268;

/** Format a Date as YYYY-MM-DD in local time (no UTC shift). */
const toLocalISODate = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const CustomDatePicker = ({
  label,
  value,
  onChange,
  disabled,
  align = "left",
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isPickingYear, setIsPickingYear] = useState(false);
  const [visibleMonth, setVisibleMonth] = useState(() =>
    value ? new Date(value) : new Date(),
  );
  const wrapperRef = useRef(null);
  const triggerRef = useRef(null);
  const panelRef = useRef(null);

  // Fixed positioning + flip-up. A calendar is tall, and inside a dialog it was
  // being cut off at the bottom with no way to reach the rest of it.
  const panelStyle = useAnchoredPanel({
    isOpen,
    triggerRef,
    panelHeight: CALENDAR_HEIGHT,
    panelWidth: CALENDAR_WIDTH,
    align,
  });

  // Follow the value when it changes from outside (editing an existing record).
  useEffect(() => {
    if (value) setVisibleMonth(new Date(value));
  }, [value]);

  useEffect(() => {
    if (!isOpen) return;

    const close = () => {
      setIsOpen(false);
      setIsPickingYear(false);
    };

    const handlePointerDown = (event) => {
      const insideTrigger = wrapperRef.current?.contains(event.target);
      const insidePanel = panelRef.current?.contains(event.target);

      if (!insideTrigger && !insidePanel) close();
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") close();
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const leadingBlanks = new Date(year, month, 1).getDay();

  const years = useMemo(() => {
    const thisYear = new Date().getFullYear();
    return Array.from({ length: 100 }, (_, index) => thisYear - 50 + index);
  }, []);

  const selected = value ? new Date(value) : null;

  const selectDay = (day) => {
    onChange(toLocalISODate(new Date(year, month, day)));
    setIsOpen(false);
  };

  const shiftMonth = (offset) =>
    setVisibleMonth(new Date(year, month + offset, 1));

  return (
    <div className="space-y-1.5" ref={wrapperRef}>
      {label && <label className="eyebrow block">{label}</label>}

      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          onClick={() => !disabled && setIsOpen((previous) => !previous)}
          className={`${FIELD_CLASS} ${isOpen ? FIELD_OPEN_CLASS : ""} ${
            disabled ? "cursor-not-allowed opacity-50" : ""
          }`}
        >
          <CalendarIcon className="h-4 w-4 shrink-0 text-subtle" />
          <span
            className={value ? "font-medium text-foreground" : "text-subtle"}
          >
            {value ? new Date(value).toLocaleDateString() : "mm/dd/yyyy"}
          </span>
        </button>

        {/* Portalled for the same reason as the dropdown above. */}
        {createPortal(
          <AnimatePresence>
            {isOpen && panelStyle && (
              <motion.div
                ref={panelRef}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 4 }}
                transition={{ duration: 0.14 }}
                style={panelStyle}
                className="scroll-slim z-[200] overflow-y-auto rounded-lg border border-line bg-card p-4 shadow-2xl"
              >
                <div className="mb-3 flex items-center justify-between">
                  {isPickingYear ? (
                    <span className="w-7" />
                  ) : (
                    <button
                      type="button"
                      onClick={() => shiftMonth(-1)}
                      aria-label="Previous month"
                      className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setIsPickingYear((previous) => !previous)}
                    className="rounded-md px-2 py-1 text-sm font-semibold transition-colors hover:bg-muted"
                  >
                    {MONTHS[month]} {year}
                  </button>

                  {isPickingYear ? (
                    <span className="w-7" />
                  ) : (
                    <button
                      type="button"
                      onClick={() => shiftMonth(1)}
                      aria-label="Next month"
                      className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {isPickingYear ? (
                  <div className="scroll-slim grid max-h-48 grid-cols-3 gap-1.5 overflow-y-auto pr-1">
                    {years.map((option) => (
                      <button
                        type="button"
                        key={option}
                        onClick={() => {
                          setVisibleMonth(new Date(option, month, 1));
                          setIsPickingYear(false);
                        }}
                        className={`rounded-md py-2 text-xs transition-colors ${
                          option === year
                            ? "bg-primary font-semibold text-primary-foreground"
                            : "hover:bg-muted"
                        }`}
                      >
                        {option}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="grid grid-cols-7 gap-1 text-center">
                    {WEEKDAYS.map((weekday, index) => (
                      <div
                        key={`${weekday}-${index}`}
                        className="mb-1 text-[10px] font-bold text-subtle"
                      >
                        {weekday}
                      </div>
                    ))}

                    {Array.from({ length: leadingBlanks }).map((_, index) => (
                      <div key={`blank-${index}`} />
                    ))}

                    {Array.from({ length: daysInMonth }).map((_, index) => {
                      const day = index + 1;
                      const isSelected =
                        selected &&
                        selected.getDate() === day &&
                        selected.getMonth() === month &&
                        selected.getFullYear() === year;

                      return (
                        <button
                          type="button"
                          key={day}
                          onClick={() => selectDay(day)}
                          className={`rounded-full p-1.5 text-sm transition-colors ${
                            isSelected
                              ? "bg-primary font-semibold text-primary-foreground"
                              : "hover:bg-accent-soft"
                          }`}
                        >
                          {day}
                        </button>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
      </div>
    </div>
  );
};
