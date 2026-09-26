'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '../../lib/supabase/server'

export async function signUp(
  _prev: { error: string } | null,
  formData: FormData
) {
  const firstName = String(formData.get('firstName') ?? '').trim()
  const lastName = String(formData.get('lastName') ?? '').trim()
  const username = String(formData.get('username') ?? '').trim().toLowerCase()
  const email = String(formData.get('email') ?? '').trim()
  const password = String(formData.get('password') ?? '')

  if (!firstName) return { error: 'Please enter your first name.' }
  if (!lastName) return { error: 'Please enter your last name.' }
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    return { error: 'That username does not meet the requirements.' }
  }
  if (password.length < 8) {
    return { error: 'Password must be at least 8 characters.' }
  }

  const supabase = await createClient()

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { username, first_name: firstName, last_name: lastName },
    },
  })

  if (error) {
    const m = error.message.toLowerCase()
    if (m.includes('duplicate') || m.includes('unique') || m.includes('database error')) {
      return { error: 'That username is already taken.' }
    }
    if (m.includes('already registered')) {
      return { error: 'An account with that email already exists.' }
    }
    return { error: 'Could not create your account. Please try again.' }
  }

  revalidatePath('/', 'layout')
  redirect('/chat')
}

export async function signIn(
  _prev: { error: string } | null,
  formData: FormData
) {
  const email = String(formData.get('email') ?? '').trim()
  const password = String(formData.get('password') ?? '')

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })

  if (error) return { error: 'Wrong email or password.' }

  revalidatePath('/', 'layout')
  redirect('/chat')
}

export async function signOut() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  revalidatePath('/', 'layout')
  redirect('/sign-in')
}