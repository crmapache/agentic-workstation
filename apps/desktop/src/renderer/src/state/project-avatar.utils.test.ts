import { it, expect, describe } from 'vitest'

import type { Project } from '@shared/workspace'

import { HOME_ICON, HOME_AVATAR_TONE } from './project-avatar.constants'
import { projectTone, projectOwner, projectInitials } from './project-avatar.utils'

describe('projectInitials', () => {
  it('первые буквы двух слов, любые разделители и camelCase', () => {
    expect(projectInitials('agentic-workstation')).toBe('AW')
    expect(projectInitials('smooth-stream-text')).toBe('SS')
    expect(projectInitials('roasRadar')).toBe('RR')
    expect(projectInitials('gymapp_web')).toBe('GW')
  })

  it('одно слово - две первые буквы, пустое имя - знак вопроса', () => {
    expect(projectInitials('snakein')).toBe('SN')
    expect(projectInitials('x')).toBe('X')
    expect(projectInitials('---')).toBe('?')
  })
})

describe('projectTone', () => {
  it('один проект - всегда один цвет, в пределах палитры', () => {
    expect(projectTone('agentic-workstation')).toBe(projectTone('agentic-workstation'))
    expect(projectTone('roas-radar')).toBeGreaterThanOrEqual(0)
    expect(projectTone('roas-radar')).toBeLessThan(6)
  })
})

describe('projectOwner', () => {
  const projects: Project[] = [
    { id: 'home', name: 'Home', rootPath: '/Users/max/.agentic-workstation/home', home: true },
    { id: 'p1', name: 'roas-radar', rootPath: '/Users/max/Documents/Projects/roas-radar' },
  ]

  it('открытый проект - его имя и значок по имени', () => {
    expect(projectOwner('/Users/max/Documents/Projects/roas-radar', projects, 'Home')).toEqual({
      name: 'roas-radar',
      avatar: { initials: 'RR', tone: projectTone('roas-radar') },
    })
  })

  it('дом - словом дома и его знаком', () => {
    expect(projectOwner('/Users/max/.agentic-workstation/home', projects, 'Дом')).toEqual({
      name: 'Дом',
      avatar: { icon: HOME_ICON, tone: HOME_AVATAR_TONE },
    })
  })

  it('закрытый проект - последней частью пути, и на Windows тоже', () => {
    expect(projectOwner('/Users/max/Documents/Projects/arena/', projects, 'Home')?.name).toBe(
      'arena',
    )
    expect(projectOwner('C:\\Users\\max\\gorilla-logic', projects, 'Home')).toEqual({
      name: 'gorilla-logic',
      avatar: { initials: 'GL', tone: projectTone('gorilla-logic') },
    })
  })

  it('без папки - ничьё', () => {
    expect(projectOwner('', projects, 'Home')).toBeUndefined()
  })
})
