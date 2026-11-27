import type { Metadata } from "next"
import { Sparkles } from "lucide-react"
import Link from "next/link"

import { RegisterForm } from "@/components/auth/register-form"
import { AuthPage } from "@/components/auth/auth-page"
import { SessionBootstrap } from "@/components/auth/session-bootstrap"
import { getToken } from "@/lib/auth"

export const metadata: Metadata = {
  title: "ثبت‌نام سازمان | ساتک",
  description: "ساخت حساب سازمان در ساتک و شروع پیکربندی فرآیندهای خرید.",
}

export default async function RegisterPage() {
  const token = await getToken()

  return (
    <AuthPage
      icon={Sparkles}
      title="ایجاد حساب کاربری"
      subtitle="در چند ثانیه ثبت‌نام کنید و مدیریت خرید سازمان خود را آغاز کنید"
      toggle={
        <>
          قبلاً ثبت‌نام کرده‌اید؟{" "}
          <Link
            href="/login"
            className="font-medium text-frost-link transition-colors hover:text-glacier focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-electric-iris/40 rounded-sm"
          >
            وارد شوید
          </Link>
        </>
      }
    >
      <SessionBootstrap hasToken={Boolean(token)} />
      <RegisterForm />
    </AuthPage>
  )
}
