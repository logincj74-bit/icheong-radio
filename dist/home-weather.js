const clock = new Intl.DateTimeFormat('ko-KR',{
  timeZone:'Asia/Seoul',hour:'numeric',minute:'2-digit',hourCycle:'h12'
});
const dayLabel = new Intl.DateTimeFormat('ko-KR',{
  timeZone:'Asia/Seoul',weekday:'short',month:'numeric',day:'numeric'
});
const calendar = new Intl.DateTimeFormat('sv-SE',{
  timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'
});
const symbols = [
  [/thunder/,'⛈️','뇌우'], [/sleet/,'🌨️','진눈깨비'], [/snow/,'❄️','눈'],
  [/rain/,'🌧️','비'], [/fog/,'🌫️','안개'], [/partlycloudy/,'⛅','구름 조금'],
  [/fair/,'🌤️','대체로 맑음'], [/cloudy/,'☁️','흐림'],
  [/clearsky_night/,'🌙','맑음'], [/clearsky/,'☀️','맑음']
];
const condition = code => symbols.find(([pattern])=>pattern.test(code))?.slice(1) || ['','날씨 정보 없음'];
const hourLabel = new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'numeric',hourCycle:'h12'});
const cities = [['seoul','서울'],['jeonju','전주'],['ulsan','울산'],['jeju','제주'],['muju','무주'],['tongyeong','통영']];
const dataByCity = new Map();
const seoul = cities[0][0];
let cityIndex = 0;

export function homeWeather() {
  return `<button class="seoul-weather" type="button" data-action="weather" aria-haspopup="dialog">
    <span class="seoul-clock">서울 <time data-seoul-time>${clock.format(new Date())}</time></span>
    <span class="seoul-now" data-seoul-now>날씨 불러오는 중</span>
    <span class="seoul-week-label">날씨 자세히 <span aria-hidden="true">›</span></span>
  </button>`;
}

export function updateHomeWeather() {
  const widget = document.querySelector('.seoul-weather');
  if (!widget) return;
  const time = widget.querySelector('[data-seoul-time]');
  const formatted = clock.format(new Date());
  if (time.textContent !== formatted) time.textContent = formatted;
  paintCurrentWeather();
  if (!document.hidden) {
    void loadForecast(seoul);
    if (document.querySelector('#seoul-forecast').open && cityIndex > 0) void loadForecast(cities[cityIndex][0]);
  }
}

function paintCurrentWeather() {
  const now = document.querySelector('[data-seoul-now]');
  if (!now) return;
  const {forecast,failed} = dataByCity.get(seoul) || {};
  const [emoji,label] = condition(forecast?.symbol);
  const text = forecast ? `${emoji} ${forecast.temperature}°`.trim() : failed ? '날씨 연결 지연' : '날씨 불러오는 중';
  if (now.textContent !== text) now.textContent = text;
  if (forecast) now.setAttribute('aria-label',`현재 서울, ${label} ${forecast.temperature}도${failed?' · 최근 예보':''}`);
  else now.removeAttribute('aria-label');
}

async function loadForecast(city) {
  let record = dataByCity.get(city);
  if (record?.loading || Date.now() < (record?.refreshAt ?? 0)) return;
  if (!record) {
    record = {};
    dataByCity.set(city,record);
  }
  record.loading = true;
  try {
    const response = await fetch('./api/weather/'+city,{signal:AbortSignal.timeout(8500)});
    if (!response.ok) throw new Error('Weather unavailable');
    const data = await response.json();
    if (!Number.isFinite(data.temperature) || !Array.isArray(data.days) || !Array.isArray(data.hourly)) throw new Error('Invalid weather');
    record.forecast = data;
    record.failed = false;
    record.refreshAt = Date.now()+15*60000;
  } catch {
    record.failed = true;
    record.refreshAt = Date.now()+60000;
    if (Date.now()-Date.parse(record.forecast?.updatedAt) > 6*3600000) record.forecast = undefined;
  } finally {
    record.loading = false;
  }
  if (city === seoul) paintCurrentWeather();
  const panel = document.querySelector('#seoul-forecast');
  if (panel.open && cities[cityIndex][0] === city) paintForecast(panel);
}

function paintForecast(panel) {
  const [city,name] = cities[cityIndex];
  panel.querySelector('#seoul-forecast-title').textContent = name + ' 날씨';
  panel.querySelector('.forecast-city-count').textContent = `${cityIndex+1} / ${cities.length}`;
  const choose = panel.querySelector('[data-weather-city]');
  choose.value = String(cityIndex);
  const content = panel.querySelector('[data-forecast-content]');
  const {forecast,failed} = dataByCity.get(city) || {};
  if (!forecast) {
    content.innerHTML = `<p class="forecast-empty" role="status">${failed?'날씨를 불러오지 못했어요. 잠시 후 다시 확인해 주세요.':'날씨를 불러오는 중이에요.'}</p>`;
    return;
  }
  const [emoji,label] = condition(forecast.symbol);
  const today = calendar.format(new Date());
  const days = forecast.days.filter(day=>Number.isFinite(day.low) && Number.isFinite(day.high) && Number.isFinite(Date.parse(day.date+'T00:00:00+09:00')));
  const min = Math.min(...days.map(day=>day.low));
  const max = Math.max(...days.map(day=>day.high));
  const span = Math.max(1,max-min);
  const hourly = [{...forecast,at:null},...forecast.hourly.filter(hour=>Number.isFinite(hour.temperature) && Number.isFinite(Date.parse(hour.at)))];
  const dayRows = days.map(day=>{
    const [icon,description] = condition(day.symbol);
    const date = day.date === today ? '오늘' : dayLabel.format(new Date(day.date+'T00:00:00+09:00'));
    const start = (day.low-min)/span*100;
    const end = (day.high-min)/span*100;
    return `<li><strong>${date}</strong><span aria-label="${description}">${icon || '—'}</span><span class="forecast-low">${day.low}°</span>
        <span class="forecast-rail" aria-hidden="true"><i style="--range-start:${start}%;--range-end:${end}%"></i></span><span class="forecast-high">${day.high}°</span></li>`;
  }).join('');
  content.innerHTML = `
    <div class="forecast-current">
      <span class="forecast-current-temperature">${forecast.temperature}°</span>
      <div><strong>${emoji} ${label}</strong>${days[0]?.date === today ? `<small>오늘 남은 예보 ${days[0].low}° ~ ${days[0].high}°</small>` : ''}${failed?'<small>최근 예보</small>':''}</div>
    </div>
    <section class="forecast-section"><h3>시간대별 예보</h3>
      <ol class="forecast-hours" tabindex="0" aria-label="가로로 넘기는 시간대별 예보">${hourly.map(hour=>{
        const [icon,description] = condition(hour.symbol);
        return `<li><span>${hour.at ? hourLabel.format(new Date(hour.at)) : '지금'}</span><span aria-label="${description}">${icon || '—'}</span><strong>${hour.temperature}°</strong></li>`;
      }).join('')}</ol>
    </section>
    <section class="forecast-section"><h3>7일 예보</h3><ul class="forecast-days">${dayRows}</ul></section>
    ${Number.isFinite(forecast.wind) || Number.isFinite(forecast.humidity) ? `<dl class="forecast-details">
      ${Number.isFinite(forecast.wind) ? `<div><dt>바람</dt><dd>${forecast.wind.toFixed(1)} m/s</dd></div>` : ''}
      ${Number.isFinite(forecast.humidity) ? `<div><dt>습도</dt><dd>${Math.round(forecast.humidity)}%</dd></div>` : ''}
    </dl>` : ''}`;
}

function chooseForecastCity(index, panel) {
  cityIndex = (index+cities.length)%cities.length;
  panel.scrollTop = 0;
  paintForecast(panel);
  void loadForecast(cities[cityIndex][0]);
}

export function openHomeForecast() {
  const panel = document.querySelector('#seoul-forecast');
  if (panel.open) return;
  const select = panel.querySelector('[data-weather-city]');
  if (!select.options.length) {
    for (const [index,[,name]] of cities.entries()) select.add(new Option(name,index));
    select.addEventListener('change',()=>chooseForecastCity(Number(select.value),panel));
    for (const button of panel.querySelectorAll('[data-weather-step]')) {
      button.addEventListener('click',()=>chooseForecastCity(cityIndex+Number(button.dataset.weatherStep),panel));
    }
    const swipe = panel.querySelector('.forecast-swipe');
    let touch;
    swipe.addEventListener('touchstart',event=>{
      if (event.touches.length === 1) touch = event.touches[0];
    },{passive:true});
    swipe.addEventListener('touchcancel',()=>{ touch=undefined; });
    swipe.addEventListener('touchend',event=>{
      if (!touch) return;
      const end = event.changedTouches[0];
      const dx = end.clientX-touch.clientX;
      const dy = end.clientY-touch.clientY;
      touch=undefined;
      if (Math.abs(dx)>45 && Math.abs(dx)>1.5*Math.abs(dy)) chooseForecastCity(cityIndex+(dx<0?1:-1),panel);
    },{passive:true});
  }
  chooseForecastCity(0,panel);
  panel.showModal();
}
