'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { setProfileVisibility } from '@/app/chat/actions'

type Setting = 'phone_visible' | 'bio_visible'

function Toggle({ id, label, description, checked, busy, onChange }: {
  id: string
  label: string
  description: string
  checked: boolean
  busy: boolean
  onChange: (next: boolean) => void
}) {
  return (
    <div className="flex items-center justify-between gap-4 p-4">
      <div className="min-w-0">
        <p id={`${id}-label`} className="font-medium">{label}</p>
        <p className="text-sm text-gray-500">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        disabled={busy}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 flex-shrink-0 items-center rounded-full transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0B8A68] dark:focus-visible:ring-[#22C79A] ${
          checked ? 'bg-[#0B8A68] dark:bg-[#22C79A]' : 'bg-gray-300 dark:bg-gray-700'
        }`}
      >
        <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : 'translate-x-0.5'}`} />
      </button>
    </div>
  )
}

export default function PrivacyToggles({ phoneVisible, bioVisible }: { phoneVisible: boolean, bioVisible: boolean }) {
  const router = useRouter()
  const [values, setValues] = useState<Record<Setting, boolean>>({ phone_visible: phoneVisible, bio_visible: bioVisible })
  const [busy, setBusy] = useState<Setting | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Saves straight away, showing the new position at once and putting it
  // back if the save fails.
  const change = async (setting: Setting, next: boolean) => {
    setError(null)
    setBusy(setting)
    setValues(prev => ({ ...prev, [setting]: next }))
    const result = await setProfileVisibility(setting, next)
    if (result.error) {
      setValues(prev => ({ ...prev, [setting]: !next }))
      setError(result.error)
    } else {
      router.refresh()
    }
    setBusy(null)
  }

  return (
    <section className="mt-8 pb-8">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-gray-500 mb-2">Privacy</h2>
      <div className="flex flex-col bg-white dark:bg-[#0B0F14] rounded-lg border border-gray-200 dark:border-gray-800 divide-y divide-gray-200 dark:divide-gray-800">
        <Toggle
          id="phone-visible"
          label="Show my phone number"
          description="Let people you chat with see your phone number."
          checked={values.phone_visible}
          busy={busy === 'phone_visible'}
          onChange={next => change('phone_visible', next)}
        />
        <Toggle
          id="bio-visible"
          label="Show my bio to others"
          description="When off, others see no bio. You still see it here."
          checked={values.bio_visible}
          busy={busy === 'bio_visible'}
          onChange={next => change('bio_visible', next)}
        />
      </div>
      {error && <p className="text-sm text-red-600 dark:text-red-400 mt-2">{error}</p>}
    </section>
  )
}
