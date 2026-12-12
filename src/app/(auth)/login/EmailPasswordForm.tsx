'use client'

import { useActionState } from 'react'
import { Loader2, ArrowRight, X } from 'lucide-react'
import { login } from '../actions'

type LoginState = { error: string | null }

const INITIAL: LoginState = { error: null }

/**
 * La server action `login` ya existía y usa `signInWithPassword`, pero no había
 * ningún formulario que la invocara: el único acceso ofrecido era Google.
 *
 * `login` redirige en caso de éxito (Next intercepta el redirect) y devuelve
 * `{ error }` si falla, así que el estado solo transporta el mensaje.
 */
async function submit(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const result = await login(formData)
  return { error: result?.error ?? null }
}

export default function EmailPasswordForm() {
  const [state, formAction, pending] = useActionState(submit, INITIAL)

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.error && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-2xl bg-red-50 border-2 border-red-100 px-5 py-4 text-red-700"
        >
          <X className="w-5 h-5 shrink-0" />
          <span className="text-sm font-bold">{state.error}</span>
        </div>
      )}

      <div>
        <label
          htmlFor="email"
          className="block text-[11px] font-black uppercase tracking-widest text-gray-500 mb-1.5"
        >
          Correo electrónico
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          placeholder="tu@clinica.com"
          className="w-full rounded-2xl border-2 border-gray-200 bg-white px-5 py-3.5 text-sm font-medium text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100 transition-all"
        />
      </div>

      <div>
        <label
          htmlFor="password"
          className="block text-[11px] font-black uppercase tracking-widest text-gray-500 mb-1.5"
        >
          Contraseña
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          placeholder="••••••••"
          className="w-full rounded-2xl border-2 border-gray-200 bg-white px-5 py-3.5 text-sm font-medium text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none focus:ring-4 focus:ring-blue-100 transition-all"
        />
      </div>

      <button
        type="submit"
        disabled={pending}
        className="w-full flex items-center justify-center gap-2 rounded-2xl bg-blue-600 px-5 py-4 text-sm font-bold text-white hover:bg-blue-700 focus:outline-none focus:ring-4 focus:ring-blue-200 transition-all disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
      >
        {pending ? (
          <Loader2 className="w-5 h-5 animate-spin" />
        ) : (
          <ArrowRight className="w-5 h-5" />
        )}
        {pending ? 'Ingresando…' : 'Ingresar'}
      </button>
    </form>
  )
}
