import { LogIn } from "lucide-react";

export default function AuthSidePanel({ title, description, icon: Icon = LogIn, children, lower = false, centerContent = false }) {
  return (
    <aside className={`flex h-full min-h-[310px] flex-col justify-between p-5 ${lower ? "pt-[40px]" : ""}`}>
      <div className={`flex-1 ${centerContent ? "flex flex-col justify-center" : ""}`}>
        <span className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg border border-gray-200 bg-gray-50 text-[#111111]">
          <Icon className="h-6 w-6" strokeWidth={2} />
        </span>
        <h2 className="text-[22px] font-semibold leading-tight tracking-tight text-[#111111]">
          {title}
        </h2>
        <p className="mt-2 text-[15px] leading-relaxed text-gray-600">
          {description}
        </p>
      </div>
      {children && <div className="pt-8">{children}</div>}
    </aside>
  );
}