import { z } from 'zod'

import { file, line, link, label, amount, heading, percent } from './fields.ts'

/** Картинки, звук, видео, карта, файлы. */
const picture = {
  src: file.describe('path to a png, jpg, webp, gif or svg'),
  alt: label(300).optional().describe('what is on it, if there is no caption'),
}

export const MEDIA_BLOCKS = {
  image: {
    group: 'media',
    place: 'inside',
    about: 'A picture or a screenshot; opens large on click.',
    shape: z.strictObject({ ...picture, caption: line(300).optional() }),
    example: { src: '/path/to/screen.png', caption: 'The new list with 5,000 rows.' },
  },
  gallery: {
    group: 'media',
    place: 'inside',
    about: 'Several pictures in a row, with arrows when opened large.',
    shape: z.strictObject({
      items: z
        .array(z.strictObject({ ...picture, caption: line(300).optional() }))
        .min(2)
        .max(24),
    }),
    example: {
      items: [
        { src: '/path/to/one.jpg', caption: 'The lake in the morning' },
        { src: '/path/to/two.jpg', caption: 'A hanging bridge' },
      ],
    },
  },
  slider: {
    group: 'media',
    place: 'inside',
    about: 'Before and after on one picture, with a handle to drag. Both of the same size.',
    shape: z.strictObject({ before: file, after: file, caption: line(300).optional() }),
    example: {
      before: '/path/to/before.png',
      after: '/path/to/after.png',
      caption: 'Drag the handle.',
    },
  },
  marks: {
    group: 'media',
    place: 'inside',
    about:
      'Numbers on a picture with explanations next to it. x and y are percent of its width and height.',
    shape: z.strictObject({
      ...picture,
      items: z
        .array(
          z.strictObject({ x: percent, y: percent, title: line(80), text: line(300).optional() }),
        )
        .min(1)
        .max(9),
    }),
    example: {
      src: '/path/to/screen.png',
      items: [
        { x: 13, y: 14, title: 'Where you are', text: 'One line instead of four buttons.' },
        { x: 58, y: 41, title: 'What to do next' },
      ],
    },
  },
  screen: {
    group: 'media',
    place: 'inside',
    about: 'A screenshot inside a browser window or a phone.',
    shape: z.strictObject({
      ...picture,
      frame: z.enum(['browser', 'phone']),
      name: label(80).optional().describe('text in the address bar'),
    }),
    example: { src: '/path/to/page.png', frame: 'browser', name: 'example.com' },
  },
  video: {
    group: 'media',
    place: 'inside',
    about: 'A short mp4 or webm with its own player.',
    shape: z.strictObject({
      src: file.describe('path to an mp4 or webm'),
      poster: file.optional(),
      caption: line(300).optional(),
    }),
    example: { src: '/path/to/demo.mp4', caption: 'Picking a block and leaving a comment.' },
  },
  audio: {
    group: 'media',
    place: 'inside',
    about: 'A recording with a waveform.',
    shape: z.strictObject({
      src: file.describe('path to an mp3, m4a, ogg or wav'),
      title: line(120),
      who: label(120).optional(),
    }),
    example: { src: '/path/to/note.m4a', title: 'About the queue', who: 'Anna, today' },
  },
  map: {
    group: 'media',
    place: 'inside',
    about: 'Places on a map of the region around them; route: true joins them in order.',
    shape: z.strictObject({
      ...heading,
      route: z.boolean().optional(),
      points: z
        .array(
          z.strictObject({
            name: label(40),
            lat: amount.min(-85).max(85),
            lon: amount.min(-180).max(180),
            side: z.enum(['left', 'right']).optional().describe('where the name stands'),
          }),
        )
        .min(1)
        .max(30),
    }),
    example: {
      title: 'A weekend route',
      note: '130 km one way',
      route: true,
      points: [
        { name: 'San José', lat: 9.93, lon: -84.08 },
        { name: 'San Ramón', lat: 10.09, lon: -84.47, side: 'left' },
        { name: 'La Fortuna', lat: 10.47, lon: -84.64, side: 'left' },
      ],
    },
  },
  swatches: {
    group: 'media',
    place: 'inside',
    about: 'Colors with names; a click copies the value.',
    shape: z.strictObject({
      items: z
        .array(
          z.strictObject({
            name: label(40),
            color: z
              .string()
              .regex(/^#[0-9a-f]{6}$/i, 'a color like "#4c459c"')
              .meta({ kind: '"#4c459c"' }),
          }),
        )
        .min(1)
        .max(24),
    }),
    example: {
      items: [
        { name: 'Soft', color: '#e8e6fa' },
        { name: 'Deep', color: '#4c459c' },
      ],
    },
  },
  link: {
    group: 'media',
    place: 'inside',
    about: 'A card of one important link.',
    shape: z.strictObject({ link, title: line(140), text: line(300).optional() }),
    example: {
      link: 'https://example.com/guide',
      title: 'How to hand work to an agent',
      text: 'Six habits.',
    },
  },
  files: {
    group: 'media',
    place: 'inside',
    about: 'Files the reader can download.',
    shape: z.strictObject({
      items: z
        .array(
          z.strictObject({
            src: file,
            name: label(120).optional().describe('the file name, if it should differ'),
            note: label(120).optional(),
          }),
        )
        .min(1)
        .max(24),
    }),
    example: { items: [{ src: '/path/to/contract.pdf', note: 'signed' }] },
  },
} as const
