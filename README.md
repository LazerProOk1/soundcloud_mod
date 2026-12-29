<div align="center">

<img src="docs/banner.webp" alt="SoundCloud Mod: три окна приложения, каждое освещено обложкой играющей песни" width="100%" />

<br/>

[![Release](https://img.shields.io/github/v/release/LazerProOk1/soundcloud_mod?style=flat-square&color=ff5500&label=release)](https://github.com/LazerProOk1/soundcloud_mod/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/LazerProOk1/soundcloud_mod/total?style=flat-square&color=334155)](https://github.com/LazerProOk1/soundcloud_mod/releases)
[![License](https://img.shields.io/badge/license-GPL--3.0-334155?style=flat-square)](LICENSE)

Неофициальный клиент SoundCloud для компьютера.<br/>
Без рекламы и капчи, работает в России без VPN.

[Скачать](https://github.com/LazerProOk1/soundcloud_mod/releases/latest) ·
[Сайт](https://lazerprook1.github.io/soundcloud_mod/) ·
[Сообщить о проблеме](https://github.com/LazerProOk1/soundcloud_mod/issues)

</div>

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/screenshots/home.webp" />
  <img src="docs/screenshots/tour.webp" alt="Песни сменяют друг друга, и цвет всего окна меняется вместе с обложкой" width="100%" />
</picture>

Окно освещает обложка: та, что играет, или та, чью страницу вы открыли. Поэтому у каждой песни свой цвет.

## Тексты по словам

Слова загораются вместе с голосом, долгие ноты проходят по буквам, подпевки звучат поверх основной строки.
Если текст расходится с песней, приложение услышит, где вступает голос, и само сдвинет строки и подберёт скорость.
Не угадало? Откройте список найденных текстов: у каждого видна строка, которая должна звучать прямо сейчас, и нужный
легко узнать на слух. Кнопка «По голосу» попросит послушать песню ещё раз.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/screenshots/tuner.webp" />
  <img src="docs/screenshots/tune.webp" alt="Приложение слушает песню и ставит строки по голосу" width="100%" />
</picture>

<img src="docs/releases/v2.1.0-lyrics.webp" alt="Из 160 случайных песен с моделью слова загораются по одному у 146, без неё у 60" width="100%" />

## Что внутри

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/catalog.webp" alt="Каталог" /></td>
    <td width="50%"><img src="docs/screenshots/artist.webp" alt="Страница артиста" /></td>
  </tr>
  <tr>
    <td valign="top"><b>Каталог.</b> Новые релизы, чарты по жанрам, релизы по годам и подборки по вашим лайкам.</td>
    <td valign="top"><b>Артист.</b> Альбомы, популярное и волна из его песен и песен тех, кого слушают рядом.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/liked.webp" alt="Любимые треки" /></td>
    <td><img src="docs/screenshots/album.webp" alt="Страница альбома" /></td>
  </tr>
  <tr>
    <td valign="top"><b>Любимые.</b> Кольцо обложек, фильтр по артисту, загрузка всех лайков на диск.</td>
    <td valign="top"><b>Альбом.</b> Песни собраны по порядку, даже если их загрузили разные люди.</td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/stats.webp" alt="История прослушиваний" /></td>
    <td><img src="docs/screenshots/equalizer.webp" alt="Эквалайзер" /></td>
  </tr>
  <tr>
    <td valign="top"><b>История.</b> Настоящие минуты за неделю, месяц, год и всё время, главные артисты и часы, когда вы слушаете.</td>
    <td valign="top"><b>Эквалайзер.</b> Десять полос одной кривой, готовые и свои пресеты, за кривой видно сам звук.</td>
  </tr>
</table>

- **Моя волна.** Бесконечный поток под ваш вкус: «Фокус», «Энергия», «Чилл», «Ночь», «Тренировка», знакомое или открытия.
  Если артист не нравится, скажите об этом один раз: сам он больше не заиграет.
- **Офлайн.** Прослушанное остаётся на диске, лайки можно скачать целиком. Без сети играет то, что уже скачано.
- **Звук.** Собственный движок на Rust: плавные переходы и пауза, выравнивание громкости, пропуск тишины, скорость и
  тон, таймер сна, который затихает к концу.
- **Редактор плейлистов.** Название, обложка, порядок, удаление повторов и отмена. Всё сохраняется в SoundCloud.
- **Импорт** из Spotify и Яндекс Музыки по ссылке, а из ВКонтакте и Apple Music простым списком.
- **Фоны и видео.** Восемь живых фонов в цветах обложки, своя картинка или клип трека за текстом песни.
- **Discord** показывает песню, обложку, время и, если хотите, строку, которая сейчас звучит.
- **Горячие клавиши** можно назначить и поверх других программ.
- **Лёгкое.** Tauri вместо Electron: установщик для Windows весит меньше десяти мегабайт.

### Мини-плеер

Три размера, в двух из них виден текст песни. Может оставаться поверх других окон.

<p align="center">
  <img src="docs/screenshots/mini-bar.webp" alt="Мини-плеер: только кнопки" width="32%" valign="top" />
  <img src="docs/screenshots/mini-line.webp" alt="Мини-плеер: строка песни" width="32%" valign="top" />
  <img src="docs/screenshots/mini-text.webp" alt="Мини-плеер: весь текст" width="32%" valign="top" />
</p>

### Три стиля панелей

Выбираются в настройках вместе с цветом, фоном, шрифтом и масштабом.

<p align="center">
  <img src="docs/screenshots/style-gloss.webp" alt="Матовое стекло" width="32%" />
  <img src="docs/screenshots/style-liquid.webp" alt="Liquid Glass" width="32%" />
  <img src="docs/screenshots/style-flat.webp" alt="Просто" width="32%" />
</p>
<p align="center"><sub>Матовое стекло (по умолчанию), Liquid Glass и «Просто»</sub></p>

## Установка

Файлы лежат на странице [последнего релиза](https://github.com/LazerProOk1/soundcloud_mod/releases/latest).

| Система | Файл | Примечание |
|---|---|---|
| Windows 10 и 11 | `windows-x64-setup.exe` | Обновляется сам. Если появится SmartScreen: «Подробнее», затем «Выполнить в любом случае». |
| Windows 10 и 11 | `windows-x64-portable.zip` | Без установки, обновлять вручную. |
| Linux | `x86_64.AppImage` | `chmod +x` и запустить. Обновляется сам. |
| Ubuntu, Debian | `amd64.deb` | `sudo apt install ./soundcloud-mod-*.deb` |
| Fedora, openSUSE | `x86_64.rpm` | `sudo dnf install ./soundcloud-mod-*.rpm` |
| macOS 13 и новее | `macos-arm64.dmg` (M1 и новее), `macos-x86_64.dmg` (Intel) | Обновляется сам. Первый запуск нужно разрешить: [как это сделать](docs/macos.md). |

Предупреждения при первом запуске появляются из-за того, что у приложения нет платной подписи. Проверить, что файл
скачался целым, можно по `SHA256SUMS.txt` на странице релиза.

## Горячие клавиши

| Клавиша | Действие | Клавиша | Действие |
|---|---|---|---|
| `Space` | Пауза и воспроизведение | `Q` | Очередь |
| `←` `→` | Перемотка на 5 секунд | `L` | Текст песни |
| `↑` `↓` | Громкость | `[` | Боковая панель |
| `N` `P` | Следующий и предыдущий трек | `F11` | Полный экран |
| `S` `R` | Перемешивание и повтор | `Ctrl + K` | Поиск |
| `M` | Выключить звук | `Ctrl + /` | Все горячие клавиши |

## Вопросы

**Нужен ли VPN?** Нет, запросы к SoundCloud идут через прокси.

**Безопасно ли для аккаунта?** Приложение не ставит лайки и ни на кого не подписывается само, только когда нажимаете вы.

**Где хранятся данные?** На вашем компьютере. Резервную копию настроек можно сохранить в файл.

**Что уходит наружу?** Чтобы найти текст, приложение отправляет название песни и имя исполнителя серверам текстов.

## Сборка

Tauri 2, React 19, TypeScript, Tailwind CSS 4, звук на Rust (`rodio`, Symphonia).
Нужны Node.js 22+, pnpm 10+ и Rust stable.

```bash
git clone https://github.com/LazerProOk1/soundcloud_mod.git
cd soundcloud_mod/desktop
pnpm install
pnpm tauri dev
```

Проверки и правила для кода описаны в [AGENTS.md](AGENTS.md). Разработка идёт в ветке `dev`, список изменений лежит в
[CHANGELOG.md](CHANGELOG.md), планы в [docs/plan.md](docs/plan.md), идеи в [docs/ideas.md](docs/ideas.md).

## Благодарности

Основано на [SoundCloud-Desktop](https://github.com/zxcloli666/SoundCloud-Desktop) (MIT). Тексты песен:
[LRCLib](https://lrclib.net) и [Lyrics+](https://github.com/ibratabian17/lyricsplus), песню по услышанным словам
узнаёт поиск Яндекс Музыки и NetEase. Кнопки и иконки:
[led-ui](https://github.com/LazerProOk1/led-ui). Проект развивает один человек в свободное время.

## English

SoundCloud Mod is an unofficial SoundCloud desktop client for Windows, macOS and Linux. No ads, offline downloads,
word-by-word lyrics that can align themselves to the voice, a 10-band equalizer, smooth transitions, listening
history, a mini player, Discord status and a personal endless "My Wave". It is built with Tauri instead of Electron,
so the Windows installer is under ten megabytes. Get it from the
[latest release](https://github.com/LazerProOk1/soundcloud_mod/releases/latest). The app speaks English and Russian.

## Лицензия

[GPL-3.0](LICENSE) или новее: код можно брать и менять, но то, что сделано на его основе, тоже должно быть открытым.
Чьи части есть внутри, написано в [NOTICE.md](NOTICE.md). Проект не связан с SoundCloud; SoundCloud является товарным знаком SoundCloud Global Limited & Co. KG.
Снимки сделаны в самом приложении на демонстрационной медиатеке. Обложки, фотографии и названия песен принадлежат их
правообладателям; песня на снимках с текстом выдумана.
