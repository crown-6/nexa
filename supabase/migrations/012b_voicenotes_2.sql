-- 012b_voicenotes_2.sql (part b)
-- Peak amplitudes sampled at record time, so the player can draw a
-- waveform without downloading and decoding the whole file first.
alter table public.message_attachments
  add column if not exists waveform smallint[];