export default function Field({ label, children }) {
  return (
    <label className="block space-y-2">
      <span className="block text-sm font-medium text-gray-700">
        {label}
      </span>
      {children}
    </label>
  );
}