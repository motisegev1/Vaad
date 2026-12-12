import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAnchoredPopover } from './useAnchoredPopover';
import { makeChangeEvent } from './makeChangeEvent';

// With 'auto', the search box appears only when there are more options than this.
const AUTO_SEARCH_THRESHOLD = 6;

function textOf(node) {
  if (node == null || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (React.isValidElement(node)) return textOf(node.props.children);
  return '';
}

/** Reads <option>/<optgroup> children (including arrays from .map and fragments) into option objects. */
function optionsFromChildren(children, group) {
  const result = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === React.Fragment) {
      result.push(...optionsFromChildren(child.props.children, group));
    } else if (child.type === 'optgroup') {
      result.push(...optionsFromChildren(child.props.children, child.props.label));
    } else if (child.type === 'option') {
      const label = textOf(child.props.children);
      result.push({
        value: child.props.value !== undefined ? child.props.value : label,
        label,
        disabled: !!child.props.disabled,
        group,
      });
    }
  });
  return result;
}

const normalize = (s) => String(s).toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Dropdown with an inner search box. Drop-in replacement for <select>:
 * accepts the same <option> children (or an `options` array of {value, label, disabled, group})
 * and calls onChange(e) with e.target.value as a string, like a native select.
 */
export default function SearchableSelect({
  value,
  onChange,
  onValueChange,
  options: optionsProp,
  children,
  name,
  id,
  placeholder = 'בחר...',
  searchable = 'auto',
  searchPlaceholder = 'חיפוש...',
  noResultsText = 'לא נמצאו תוצאות',
  required = false,
  disabled = false,
  invalid = false,
  mono = false,
  size = 'md', // 'md' (38px, design default) | 'sm' (30px, dense rows)
  className = '',
  triggerClassName = '',
  'aria-label': ariaLabel,
  'aria-labelledby': ariaLabelledBy,
  'aria-describedby': ariaDescribedBy,
}) {
  const options = useMemo(
    () => optionsProp || optionsFromChildren(children),
    [optionsProp, children]
  );
  const stringValue = value == null ? '' : String(value);
  const selected = options.find((o) => String(o.value) === stringValue);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(-1);

  const triggerRef = useRef(null);
  const wrapperRef = useRef(null);
  const popoverRef = useRef(null);
  const searchRef = useRef(null);
  const listRef = useRef(null);
  const listId = useId();

  const showSearch = searchable === 'auto' ? options.length > AUTO_SEARCH_THRESHOLD : !!searchable;

  const filtered = useMemo(() => {
    const q = normalize(query);
    if (!q) return options;
    return options.filter((o) => normalize(o.label).includes(q) || (o.group && normalize(o.group).includes(q)));
  }, [options, query]);

  const close = useCallback(() => {
    setOpen(false);
    setQuery('');
  }, []);

  const { popoverStyle } = useAnchoredPopover(wrapperRef, popoverRef, open, close, {
    matchWidth: true,
    minWidth: 180,
  });

  const openMenu = () => {
    if (disabled) return;
    const idx = options.findIndex((o) => String(o.value) === stringValue);
    setActiveIndex(idx >= 0 ? idx : options.findIndex((o) => !o.disabled));
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => (showSearch ? searchRef.current : listRef.current)?.focus(), 0);
    return () => clearTimeout(t);
  }, [open, showSearch]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    listRef.current?.querySelector(`[data-index="${activeIndex}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, open]);

  // Keep the active option valid when the filter changes.
  useEffect(() => {
    if (!open) return;
    const stillThere = activeIndex >= 0 && activeIndex < filtered.length && !filtered[activeIndex].disabled;
    if (!stillThere) setActiveIndex(filtered.findIndex((o) => !o.disabled));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, open]);

  const choose = (option) => {
    if (!option || option.disabled) return;
    const next = String(option.value);
    if (next !== stringValue) {
      onChange?.(makeChangeEvent({ name, id, value: next, type: 'select-one' }));
      onValueChange?.(next);
    }
    close();
    triggerRef.current?.focus();
  };

  const moveActive = (delta) => {
    if (!filtered.length) return;
    let i = activeIndex;
    for (let step = 0; step < filtered.length; step++) {
      i = (i + delta + filtered.length) % filtered.length;
      if (!filtered[i].disabled) break;
    }
    setActiveIndex(i);
  };

  const handleMenuKeyDown = (e) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        moveActive(1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        moveActive(-1);
        break;
      case 'Home':
        if (!showSearch) {
          e.preventDefault();
          setActiveIndex(filtered.findIndex((o) => !o.disabled));
        }
        break;
      case 'End':
        if (!showSearch) {
          e.preventDefault();
          for (let i = filtered.length - 1; i >= 0; i--) {
            if (!filtered[i].disabled) {
              setActiveIndex(i);
              break;
            }
          }
        }
        break;
      case 'Enter':
        e.preventDefault();
        choose(filtered[activeIndex]);
        break;
      case 'Escape':
        e.preventDefault();
        close();
        triggerRef.current?.focus();
        break;
      case 'Tab':
        close();
        break;
      default:
    }
  };

  const handleTriggerKeyDown = (e) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
      e.preventDefault();
      openMenu();
    }
  };

  const borderClass = invalid
    ? 'border-light-error dark:border-dark-error'
    : 'border-light-outline-variant hover:border-light-primary dark:border-dark-outline-variant dark:hover:border-dark-primary';
  const isPlaceholder = !selected || stringValue === '';
  const activeId = activeIndex >= 0 ? `${listId}-opt-${activeIndex}` : undefined;

  let lastGroup;

  return (
    <div ref={wrapperRef} className={`tw relative ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        disabled={disabled}
        onClick={() => (open ? close() : openMenu())}
        onKeyDown={handleTriggerKeyDown}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledBy}
        aria-describedby={ariaDescribedBy}
        aria-invalid={invalid || undefined}
        className={`w-full ${size === 'sm' ? 'min-h-[30px] px-gutter-sm py-gutter-xs' : 'min-h-[38px] px-gutter-md py-gutter-sm'} rounded border ${borderClass} bg-light-surface-container-lowest flex items-center justify-between gap-gutter-sm text-right ${mono ? 'font-mono tabular-nums' : 'font-body'} ${size === 'sm' ? 'text-label-lg' : 'text-body-md'} transition-colors duration-state-change focus-visible:ring-2 focus-visible:ring-light-primary disabled:opacity-60 disabled:cursor-not-allowed dark:bg-dark-surface-container-lowest ${triggerClassName}`}
      >
        <span
          className={`truncate ${isPlaceholder ? 'text-light-on-surface-variant dark:text-dark-on-surface-variant' : 'text-light-on-surface dark:text-dark-on-surface'}`}
        >
          {selected ? selected.label || placeholder : placeholder}
        </span>
        <span
          className={`material-symbols-outlined text-[18px] text-light-on-surface-variant shrink-0 transition-transform duration-state-change dark:text-dark-on-surface-variant ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        >
          expand_more
        </span>
      </button>

      {/* Lets native form validation and FormData see the value. */}
      <input
        tabIndex={-1}
        aria-hidden="true"
        name={name}
        value={stringValue}
        required={required}
        onChange={() => {}}
        onInvalid={() => triggerRef.current?.focus()}
        className="absolute inset-x-0 bottom-0 h-px w-full opacity-0 pointer-events-none"
      />

      {open &&
        createPortal(
          <div
            ref={popoverRef}
            data-ui-popover=""
            dir="rtl"
            style={popoverStyle}
            onKeyDown={handleMenuKeyDown}
            className="tw rounded-md border border-light-outline-variant bg-light-surface-container-lowest shadow-lg overflow-hidden font-body dark:border-dark-outline-variant dark:bg-dark-surface-container-lowest"
          >
            {showSearch && (
              <div className="p-gutter-xs border-b border-light-outline-variant bg-light-surface-container-low dark:border-dark-outline-variant dark:bg-dark-surface-container-low">
                <div className="relative">
                  <span
                    className="material-symbols-outlined text-[16px] text-light-on-surface-variant absolute right-2.5 top-1/2 -translate-y-1/2 dark:text-dark-on-surface-variant"
                    aria-hidden="true"
                  >
                    search
                  </span>
                  <input
                    ref={searchRef}
                    type="search"
                    role="combobox"
                    aria-expanded="true"
                    aria-controls={listId}
                    aria-activedescendant={activeId}
                    aria-autocomplete="list"
                    autoComplete="off"
                    placeholder={searchPlaceholder}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    className="w-full pr-8 pl-gutter-sm py-gutter-xs rounded border border-light-outline-variant bg-light-surface-container-lowest text-body-md text-light-on-surface placeholder:text-light-on-surface-variant focus:border-light-primary focus-visible:ring-2 focus-visible:ring-light-primary dark:border-dark-outline-variant dark:bg-dark-surface-container-lowest dark:text-dark-on-surface"
                  />
                </div>
              </div>
            )}

            <div
              ref={listRef}
              id={listId}
              role="listbox"
              tabIndex={-1}
              aria-activedescendant={showSearch ? undefined : activeId}
              aria-label={ariaLabel}
              className="max-h-60 overflow-y-auto py-gutter-xs focus:outline-none"
            >
              {filtered.length === 0 && (
                <div className="px-gutter-md py-gutter-sm text-body-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  {noResultsText}
                </div>
              )}
              {filtered.map((option, index) => {
                const isSelected = String(option.value) === stringValue;
                const isActive = index === activeIndex;
                const groupHeader =
                  option.group && option.group !== lastGroup ? (
                    <div
                      key={`g-${option.group}-${index}`}
                      role="presentation"
                      className="px-gutter-md pt-gutter-sm pb-gutter-xs font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    >
                      {option.group}
                    </div>
                  ) : null;
                lastGroup = option.group;
                const stateClass = option.disabled
                  ? 'text-light-outline-variant cursor-not-allowed dark:text-dark-outline-variant'
                  : isSelected
                    ? 'bg-light-surface-container text-light-primary dark:bg-dark-surface-container dark:text-dark-primary'
                    : isActive
                      ? 'bg-light-surface-container-low text-light-on-surface dark:bg-dark-surface-container-low dark:text-dark-on-surface'
                      : 'text-light-on-surface hover:bg-light-surface-container-low dark:text-dark-on-surface dark:hover:bg-dark-surface-container-low';
                return (
                  <React.Fragment key={`${String(option.value)}-${index}`}>
                    {groupHeader}
                    <div
                      id={`${listId}-opt-${index}`}
                      data-index={index}
                      role="option"
                      aria-selected={isSelected}
                      aria-disabled={option.disabled || undefined}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => !option.disabled && setActiveIndex(index)}
                      onClick={() => choose(option)}
                      className={`w-full px-gutter-md py-gutter-xs flex items-center justify-between gap-gutter-sm text-right text-body-md cursor-pointer ${mono ? 'font-mono tabular-nums' : ''} ${isActive && isSelected ? 'ring-1 ring-inset ring-light-primary' : ''} ${stateClass}`}
                    >
                      <span className="truncate">{option.label || placeholder}</span>
                      {isSelected && (
                        <span className="material-symbols-outlined text-[16px] shrink-0" aria-hidden="true">
                          check
                        </span>
                      )}
                    </div>
                  </React.Fragment>
                );
              })}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
