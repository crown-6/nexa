'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '../../lib/supabase/server'
import { createAdminClient } from '../../lib/supabase/admin'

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
  const identifier = String(formData.get('identifier') ?? '').trim()
  const password = String(formData.get('password') ?? '')

  if (!identifier) return { error: 'Enter your email or username.' }
  if (!password) return { error: 'Enter your password.' }

  let email = identifier

  // No @ means they typed a username, so find the matching email.
  if (!identifier.includes('@')) {
    const admin = createAdminClient()

    const { data: profile } = await admin
      .from('profiles')
      .select('id')
      .eq('username', identifier.toLowerCase())
      .maybeSingle()

    if (!profile) return { error: 'Wrong username or password.' }

    const { data: userData } = await admin.auth.admin.getUserById(profile.id)
    if (!userData?.user?.email) {
      return { error: 'Wrong username or password.' }
    }

    email = userData.user.email
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithPassword({ email, password })

  if (error) {
    const m = error.message.toLowerCase()
    if (m.includes('not confirmed')) {
      return {
        error:
          'This account has not been confirmed yet. Check your inbox for the confirmation link.',
      }
    }
    return { error: 'Wrong email, username or password.' }
  }

  revalidatePath('/', 'layout')
  redirect('/chat')
}

export async function signOut() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  revalidatePath('/', 'layout')
  redirect('/sign-in')
}