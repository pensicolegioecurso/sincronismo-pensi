export default function AuthError({ children, compact = false }) {
  if (!children) return null;
  return (
    <div role="alert" className={`bg-red-50 border border-red-100 rounded-xl font-medium text-red-600 ${compact ? "mb-3 px-3 py-2 text-xs" : "mb-5 px-4 py-3 text-[13px]"}`}>
      {children}
    </div>
  );
}