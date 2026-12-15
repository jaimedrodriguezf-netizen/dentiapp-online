import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import EmailPasswordForm from './EmailPasswordForm'

const login = vi.fn()
vi.mock('../actions', () => ({ login: (...args: unknown[]) => login(...args) }))

beforeEach(() => {
  login.mockReset()
})

describe('EmailPasswordForm', () => {
  it('expone email y contraseña con los nombres que lee la server action', () => {
    render(<EmailPasswordForm />)

    const email = screen.getByLabelText(/correo electrónico/i)
    const password = screen.getByLabelText(/contraseña/i)

    // `login(formData)` lee exactamente formData.get('email') y ('password').
    expect(email).toHaveAttribute('name', 'email')
    expect(email).toHaveAttribute('type', 'email')
    expect(password).toHaveAttribute('name', 'password')
    expect(password).toHaveAttribute('type', 'password')
  })

  it('no muestra ningún error antes de enviar', () => {
    render(<EmailPasswordForm />)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('envía los valores y muestra el error que devuelve la acción', async () => {
    login.mockResolvedValue({ error: 'Correo o contraseña incorrectos' })
    render(<EmailPasswordForm />)

    fireEvent.change(screen.getByLabelText(/correo electrónico/i), {
      target: { value: 'test@dentiapp.online' },
    })
    fireEvent.change(screen.getByLabelText(/contraseña/i), {
      target: { value: 'secreto123' },
    })
    fireEvent.click(screen.getByRole('button', { name: /ingresar/i }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('Correo o contraseña incorrectos')
    })

    const enviado = login.mock.calls[0][0] as FormData
    expect(enviado.get('email')).toBe('test@dentiapp.online')
    expect(enviado.get('password')).toBe('secreto123')
  })

  it('no muestra error si la acción no devuelve ninguno', async () => {
    login.mockResolvedValue(undefined)
    render(<EmailPasswordForm />)

    fireEvent.click(screen.getByRole('button', { name: /ingresar/i }))

    await waitFor(() => expect(login).toHaveBeenCalledTimes(1))
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
