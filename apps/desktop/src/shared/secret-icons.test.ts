import { it, expect, describe } from 'vitest'

import { autoIcon, isSecretIcon, GENERAL_ICONS, isServiceIcon } from './secret-icons'

const icon = (title: string, urls: string[] = [], vars: string[] = []) =>
  autoIcon({ title, urls, vars })

describe('autoIcon', () => {
  it('имя записи называет сервис точнее сайта', () => {
    expect(icon('Work - Jira (Atlassian)', ['https://id.atlassian.com'])).toBe('jira')
    expect(icon('Work - Figma', ['https://accounts.google.com'])).toBe('figma')
    expect(icon('Work - PIN (Windows Hello)', ['http://192.168.1.60'])).toBe('windows')
  })

  it('из нескольких сервисов в имени - первый, с одного места - самый длинный', () => {
    expect(icon('Microsoft / Teams / Office 365')).toBe('microsoft')
    expect(icon('Google Cloud - billing')).toBe('google-cloud')
  })

  it('по сайту: хост или поддомен, самый точный', () => {
    expect(icon('Work account', ['https://accounts.google.com/signin'])).toBe('google')
    expect(icon('Work account', ['mail.google.com'])).toBe('gmail')
    expect(icon('Service desk', ['https://acme.atlassian.net'])).toBe('atlassian')
    expect(icon('Account', ['https://notgithub.com'])).toBeNull()
  })

  it('по своему домену компании', () => {
    expect(icon('Domain account', ['https://jira.acme.se'])).toBe('jira')
  })

  it('по именам переменных', () => {
    expect(icon('Production', [], ['STRIPE_SECRET_KEY'])).toBe('stripe')
  })

  it('общий значок - когда сервиса нет', () => {
    expect(icon('Acme (VPN)', ['http://192.168.1.69'])).toBe('shield')
    expect(icon('Рабочий ноутбук, локальный вход')).toBe('laptop')
    expect(icon('Something', ['http://192.168.1.69'])).toBeNull()
  })

  it('обычное слово в имени - не сервис, а само имя сервиса частью записи - он', () => {
    expect(icon('Mailbox on the box')).toBe('mail')
    expect(icon('Work - Box (admin)')).toBe('box')
    expect(icon('Signal tower, linear motor')).toBeNull()
  })

  it('часть чужого слова - не сервис', () => {
    expect(icon('Githubber')).toBeNull()
    expect(icon('Pineapple farm')).toBeNull()
  })
})

describe('имена значков', () => {
  it('общие не пересекаются с сервисами: у имени одно значение', () => {
    expect(GENERAL_ICONS.filter(isServiceIcon)).toEqual([])
  })

  it('незнакомый значок не свой', () => {
    expect(isSecretIcon('github')).toBe(true)
    expect(isSecretIcon('laptop')).toBe(true)
    expect(isSecretIcon('from-the-future')).toBe(false)
  })
})
