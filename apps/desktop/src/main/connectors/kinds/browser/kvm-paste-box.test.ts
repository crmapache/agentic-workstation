import { it, expect, describe } from 'vitest'

import { isKvmAddress } from './kvm-paste-box'

describe('адрес страницы KVM', () => {
  it.each([
    'https://r12.glkvm.com/access/wp4hge6/#/',
    'https://www.glkvm.com/',
    'https://192.168.100.69/',
    'https://10.1.2.3/',
    'https://172.16.0.5/',
    'https://172.31.255.1/',
    'http://127.0.0.1:8080/',
    'https://glkvm.local/',
  ])('берёт %s', (url) => {
    expect(isKvmAddress(url)).toBe(true)
  })

  it.each([
    'https://glkvm.com.evil.example/',
    'https://evilglkvm.com/',
    'https://glkvm.com@evil.example/',
    'https://192.168.100.69.evil.example/',
    'https://192.168.100.69@evil.example/',
    'https://172.15.0.1/',
    'https://172.32.0.1/',
    'https://192.169.1.1/',
    'https://8.8.8.8/',
    'https://jira.cma.se/browse/X-1',
    'http://localhost:3000/',
    'file:///Users/me/glkvm.com/index.html',
    'javascript:alert(1)',
    'about:blank',
    '',
  ])('не берёт %s', (url) => {
    expect(isKvmAddress(url)).toBe(false)
  })
})
