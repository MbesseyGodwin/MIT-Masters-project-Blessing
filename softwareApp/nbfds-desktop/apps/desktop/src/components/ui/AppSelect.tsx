import React from "react";
import Select, { StylesConfig } from "react-select";

export interface SelectOption<T extends string | number = string> {
  value: T;
  label: string;
}

interface AppSelectProps<T extends string | number = string> {
  options: SelectOption<T>[];
  value: T;
  onChange: (value: T) => void;
  placeholder?: string;
  isSearchable?: boolean;
  isDisabled?: boolean;
  className?: string;
}

const darkStyles: StylesConfig<SelectOption<string | number>, false> = {
  control: (base, state) => ({
    ...base,
    backgroundColor: "#020617",
    borderColor: state.isFocused ? "#3b82f6" : "rgba(51, 65, 85, 0.9)",
    borderRadius: "0.5rem",
    minHeight: "34px",
    fontSize: "0.75rem",
    boxShadow: state.isFocused ? "0 0 0 1px #3b82f6" : "none",
    "&:hover": {
      borderColor: state.isFocused ? "#3b82f6" : "#475569",
    },
  }),
  valueContainer: (base) => ({
    ...base,
    padding: "0 10px",
  }),
  input: (base) => ({
    ...base,
    color: "#f1f5f9",
    margin: 0,
    padding: 0,
  }),
  singleValue: (base) => ({
    ...base,
    color: "#f1f5f9",
  }),
  placeholder: (base) => ({
    ...base,
    color: "#64748b",
  }),
  indicatorSeparator: () => ({
    display: "none",
  }),
  dropdownIndicator: (base) => ({
    ...base,
    color: "#94a3b8",
    padding: "4px 8px",
    "&:hover": { color: "#f8fafc" },
  }),
  menuPortal: (base) => ({
    ...base,
    zIndex: 9999,
  }),
  menu: (base) => ({
    ...base,
    backgroundColor: "#0f172a",
    border: "1px solid #334155",
    borderRadius: "0.5rem",
    overflow: "hidden",
    boxShadow: "0 16px 40px rgba(0,0,0,0.65)",
  }),
  menuList: (base) => ({
    ...base,
    padding: "4px",
  }),
  option: (base, state) => ({
    ...base,
    fontSize: "0.75rem",
    borderRadius: "0.375rem",
    backgroundColor: state.isSelected
      ? "#2563eb"
      : state.isFocused
      ? "#1e293b"
      : "transparent",
    color: state.isSelected ? "#ffffff" : "#e2e8f0",
    cursor: "pointer",
    padding: "7px 10px",
  }),
};

export function AppSelect<T extends string | number = string>({
  options,
  value,
  onChange,
  placeholder = "Select...",
  isSearchable = true,
  isDisabled = false,
  className = "",
}: AppSelectProps<T>) {
  const selected = options.find((o) => o.value === value) ?? null;

  return (
    <Select<SelectOption<string | number>, false>
      className={className}
      options={options}
      value={selected}
      onChange={(opt) => {
        if (opt) onChange(opt.value as T);
      }}
      placeholder={placeholder}
      isSearchable={isSearchable}
      isDisabled={isDisabled}
      styles={darkStyles}
      menuPortalTarget={typeof document !== "undefined" ? document.body : undefined}
      menuPosition="fixed"
    />
  );
}
