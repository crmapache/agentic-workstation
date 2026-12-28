/**
 * Страницы для картинки, точек и разницы снимков (ADR 0301): что модель видит на картинке, туда и
 * должна попасть.
 */

/** Цвет цели на картинке: так тест находит её глазами модели, а не по координатам страницы. */
export const TARGET_COLOR = [255, 0, 255] as const

/**
 * Список рейсов на всю ширину: у каждой строки такая же кнопка «Select», и expect промаха на соседнюю
 * не заметит. Нажатая строка - в window.picked, место нажатия - в window.pressed. Цель - строка и
 * колонка из адреса: ?row=7&col=11.
 */
export const flightsPage = (
  row: number,
  col: number,
): string => `<!doctype html><title>Flights</title>
<style>
  body{margin:0;font:12px sans-serif;background:#fff}
  .grid{display:grid;grid-template-columns:repeat(12,1fr);width:100vw;box-sizing:border-box}
  button{height:22px;margin:2px;border:0;background:#ddd;font:12px sans-serif}
  button.target{background:rgb(${TARGET_COLOR.join(',')});color:rgb(${TARGET_COLOR.join(',')})}
</style>
<div class="grid" id="grid"></div>
<script>
  window.picked = []
  const grid = document.getElementById('grid')
  for (let index = 0; index < 12 * 24; index += 1) {
    const button = document.createElement('button')
    const place = [Math.floor(index / 12), index % 12]
    button.textContent = 'Select'
    if (place[0] === ${row} && place[1] === ${col}) button.className = 'target'
    button.onclick = () => window.picked.push(place.join(':'))
    grid.appendChild(button)
  }
</script>`

/**
 * Карта мест на svg и голых div: в дереве доступности их нет, скрипт находит их по атрибутам. Внутри
 * плитки «Offer» - своя кнопка ровно посередине. Рядом - фрейм с кнопкой.
 */
export const seatsPage = `<!doctype html><title>Seats</title>
<style>body{margin:0;font:14px sans-serif}.tile{position:absolute;left:1200px;top:100px;width:300px;height:80px;background:#eef}</style>
<h1 style="margin:10px">Pick a seat</h1>
<svg id="map" width="1100" height="300" style="position:absolute;left:40px;top:80px"></svg>
<div data-plain="1" onclick="window.picked.push('plain')" style="position:absolute;left:1200px;top:200px;width:300px;height:60px;background:#fee"><span style="display:block;height:60px"></span></div>
<div class="tile" data-offer="1"><button style="position:absolute;left:100px;top:20px;width:100px;height:40px" onclick="window.picked.push('remove')">Remove offer</button></div>
<iframe title="Extras" src="/seat-frame" style="position:absolute;left:1200px;top:300px;width:300px;height:120px"></iframe>
<script>
  window.picked = []
  const map = document.getElementById('map')
  for (let index = 0; index < 60; index += 1) {
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g')
    const seat = document.createElementNS('http://www.w3.org/2000/svg', 'rect')
    const name = Math.floor(index / 6) + 1 + 'ABCDEF'[index % 6]
    for (const [key, value] of Object.entries({ x: (index % 6) * 40, y: Math.floor(index / 6) * 28, width: 30, height: 22, fill: '#9c9' })) seat.setAttribute(key, value)
    group.dataset.seat = name
    group.addEventListener('click', () => { window.picked.push(name); seat.setAttribute('fill', '#c33') })
    group.appendChild(seat)
    map.appendChild(group)
  }
</script>`

export const seatFramePage = `<!doctype html><title>Extras doc</title>
<button id="bag" onclick="this.textContent = 'Bag added'">Add bag</button>`

/**
 * Одностраничный сайт: адрес меняет сам (pushState), список перерисовывает новыми узлами или
 * правит на месте, сообщения от людей приходят сами.
 */
export const appPage = `<!doctype html><title>App</title>
<style>ul{list-style:none}</style>
<nav><button id="tab" onclick="history.pushState({}, '', '/app/messages'); document.getElementById('where').textContent = 'Messages'">Messages</button></nav>
<p id="where">Start</p>
<ul id="list"></ul>
<div id="talk"><p>Ana: Hi, are you there?</p></div>
<div id="composer" contenteditable="true" role="textbox" aria-label="Message" style="border:1px solid #888;min-height:40px;width:400px"></div>
<script>
  window.sent = []
  const list = document.getElementById('list')
  const add = (name) => { const item = document.createElement('li'); item.innerHTML = '<button>' + name + '</button>'; return item }
  for (let index = 0; index < 40; index += 1) list.appendChild(add('Trip number ' + index))
  window.rename = (index, name) => { list.children[index].firstChild.firstChild.data = name }
  window.insert = (index, name) => { list.insertBefore(add(name), list.children[index]) }
  window.drop = (index) => { list.children[index].remove() }
  window.say = (text) => { const line = document.createElement('p'); line.textContent = text; document.getElementById('talk').appendChild(line) }
  document.getElementById('composer').addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey) return
    event.preventDefault()
    window.sent.push(event.currentTarget.innerText)
    event.currentTarget.textContent = ''
  })
</script>`
