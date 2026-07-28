import { Button } from "@heroui/react";

export function PageHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        gap: "1rem",
        alignItems: "flex-start",
        marginBottom: "1.25rem",
      }}
    >
      <div>
        <h1 style={{ margin: 0, fontSize: "1.65rem", fontWeight: 700 }}>{title}</h1>
        {description ? (
          <p className="panel-muted" style={{ margin: "0.35rem 0 0" }}>
            {description}
          </p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

export function SaveButton({ label = "Salvar" }: { label?: string }) {
  return (
    <Button type="submit" variant="primary">
      {label}
    </Button>
  );
}

export function Field({
  label,
  name,
  defaultValue,
  placeholder,
  type = "text",
}: {
  label: string;
  name: string;
  defaultValue?: string | number | null;
  placeholder?: string;
  type?: string;
}) {
  return (
    <label style={{ display: "block" }}>
      <span className="panel-label">{label}</span>
      <input
        className="panel-input"
        name={name}
        type={type}
        defaultValue={defaultValue ?? ""}
        placeholder={placeholder}
      />
    </label>
  );
}

export function TextArea({
  label,
  name,
  defaultValue,
  rows = 4,
}: {
  label: string;
  name: string;
  defaultValue?: string | null;
  rows?: number;
}) {
  return (
    <label style={{ display: "block" }}>
      <span className="panel-label">{label}</span>
      <textarea
        className="panel-input"
        name={name}
        rows={rows}
        defaultValue={defaultValue ?? ""}
        style={{ resize: "vertical" }}
      />
    </label>
  );
}
