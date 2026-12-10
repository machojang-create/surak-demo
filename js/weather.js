/* 오늘 수락산 날씨 — 자료: MET Norway(api.met.no, 상업 사용 가능·출처 표시). 좌표는 수락산역(고정)이며 방문자 위치는 쓰지 않는다.
   산 위 기온은 높이 100m마다 0.65도 낮아진다고 보고 어림한 값이다. */
(function () {
  var box = document.querySelector('[data-wx]');
  if (!box) return;
  var out = box.querySelector('.wx-b');
  var LAT = 37.6778, LON = 127.0553, DROP = 3.8; /* (637m - 50m) × 0.0065 */
  var KST = 9 * 3600e3;
  var day = function (ms) { return new Date(ms + KST).toISOString().slice(0, 10); };
  var hm = function (iso) { return new Date(Date.parse(iso) + KST).toISOString().slice(11, 16); };
  var r = function (n) { return Math.round(n); };

  function sky(code, night) {
    if (/thunder/.test(code)) return ['⛈️', '천둥번개'];
    if (/sleet/.test(code)) return ['🌨️', '진눈깨비'];
    if (/snow/.test(code)) return ['🌨️', '눈'];
    if (/rain/.test(code)) return ['🌧️', '비'];
    if (/fog/.test(code)) return ['🌫️', '안개'];
    if (/partlycloudy/.test(code)) return ['⛅', '구름 조금'];
    if (/cloudy/.test(code)) return ['☁️', '흐림'];
    if (/fair/.test(code)) return [night ? '🌙' : '🌤️', '대체로 맑음'];
    return [night ? '🌙' : '☀️', '맑음'];
  }
  function tip(code, temp, wind, wet) {
    if (/thunder/.test(code)) return '천둥번개 예보입니다. 능선과 바위에는 오르지 마세요.';
    if (/snow|sleet/.test(code) || (wet && temp - DROP <= 0)) return '산 위는 얼어붙었을 수 있습니다. 아이젠이 없다면 산행을 미뤄 주세요.';
    if (/rain/.test(code)) return '비에 젖은 바위는 미끄럽습니다. 깔딱고개는 다음 기회에.';
    if (temp - DROP <= 0) return '정상은 영하입니다. 장갑·모자·아이젠을 챙기고 해 지기 전에 내려오세요.';
    if (wind >= 8) return '바람이 셉니다. 능선에서는 몸을 낮추고 모자를 단단히.';
    if (temp >= 30) return '무더위입니다. 물을 넉넉히 챙기고 한낮 산행은 피하세요.';
    return '걷기 좋은 날입니다. 해 지기 1시간 전에는 하산을 시작하세요.';
  }
  function range(series, d) {
    var t = [], rain = 0, until = 0;
    series.forEach(function (x) {
      var ms = Date.parse(x.time);
      if (day(ms) !== d) return;
      t.push(x.data.instant.details.air_temperature);
      var one = x.data.next_1_hours, six = x.data.next_6_hours;
      if (ms < until) return;
      if (one) { rain += one.details.precipitation_amount || 0; until = ms + 3600e3; }
      else if (six) { rain += six.details.precipitation_amount || 0; until = ms + 6 * 3600e3; }
    });
    return t.length ? { lo: r(Math.min.apply(null, t)), hi: r(Math.max.apply(null, t)), rain: rain } : null;
  }
  function cell(label, v) {
    if (!v) return '';
    return '<div class="wx-c"><b>' + label + '</b><span>' + v.lo + '° / ' + v.hi + '°</span><small>' + (v.rain >= 0.1 ? '강수 ' + v.rain.toFixed(1) + 'mm' : '비·눈 없음') + '</small></div>';
  }
  function draw(w, sun) {
    var s = w.properties.timeseries, now = Date.now();
    var i = 0;
    while (i < s.length - 1 && Date.parse(s[i + 1].time) <= now) i++;
    var cur = s[i].data, d = cur.instant.details;
    var nx = cur.next_1_hours || cur.next_6_hours;
    var code = nx ? nx.summary.symbol_code : 'cloudy';
    var night = /_night/.test(code);
    var k = sky(code, night);
    var wet = !!(nx && nx.details.precipitation_amount > 0);
    var t = d.air_temperature;
    out.innerHTML =
      '<div class="wx-now"><span class="wx-ic" aria-hidden="true">' + k[0] + '</span><div><div class="wx-t">' + r(t) + '°<em>' + k[1] + '</em></div>' +
      '<div class="wx-s">바람 ' + d.wind_speed.toFixed(1) + 'm/s · 습도 ' + r(d.relative_humidity) + '%</div>' +
      '<div class="wx-s">정상(637m)은 약 <strong>' + r(t - DROP) + '°</strong> (어림)</div></div></div>' +
      '<div class="wx-row">' + cell('오늘 남은 시간', range(s.slice(i), day(now))) + cell('내일', range(s, day(now + 864e5))) +
      (sun ? '<div class="wx-c"><b>해</b><span>' + sun[0] + ' – ' + sun[1] + '</span><small>해 뜸 – 해 짐</small></div>' : '') + '</div>' +
      '<p class="wx-tip">' + tip(code, t, d.wind_speed, wet) + '</p>';
  }
  function fail() {
    out.innerHTML = '<p class="wx-load">지금은 날씨를 불러오지 못했어요. 아래 기상청 날씨누리에서 확인해 주세요.</p>';
  }
  function get(url) {
    return fetch(url).then(function (res) { if (!res.ok) throw new Error(res.status); return res.json(); });
  }
  var cached;
  try { cached = JSON.parse(localStorage.getItem('ss_wx2')); } catch (e) {}
  if (cached && Date.now() - cached.at < 30 * 60e3 && day(cached.at) === day(Date.now())) {
    try { draw(cached.w, cached.sun); return; } catch (e) {}
  }
  var q = 'lat=' + LAT + '&lon=' + LON;
  Promise.all([
    get('https://api.met.no/weatherapi/locationforecast/2.0/compact?' + q),
    get('https://api.met.no/weatherapi/sunrise/3.0/sun?' + q + '&date=' + day(Date.now()) + '&offset=%2B09:00')
      .then(function (j) { return [hm(j.properties.sunrise.time), hm(j.properties.sunset.time)]; })
      .catch(function () { return null; })
  ]).then(function (a) {
    draw(a[0], a[1]);
    try { localStorage.setItem('ss_wx2', JSON.stringify({ at: Date.now(), w: a[0], sun: a[1] })); } catch (e) {}
  }).catch(fail);
})();
