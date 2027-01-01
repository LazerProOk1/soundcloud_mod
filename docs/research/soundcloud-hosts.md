# Адреса SoundCloud для обхода блокировок

Для раздела «Связь» из [плана](../plan.md#222-связь-и-обход-блокировок). Собрано 1 января 2027 из советов слушателей zapret и из кода
приложения. По сети адреса не проверялись: какие из них нужны на деле, покажет проверка у провайдера, где SoundCloud закрыт.

## Хватает почти всегда

ByeDPI, GoodbyeDPI и zapret сами берут поддомены.

```text
soundcloud.com
sndcdn.com
soundcloud.cloud
```

Серверы самого приложения (`lib/constants.ts`), их добавлять, если закрыты и они:

- `scdinternal.site`: вход, обложки и часть звука.
- `scnative.space`: хранилище песен, приложение пробует его первым, и запасные обложки.
- `scnative.dev`: запасной путь к хранилищу. По заметке в коде, в России он закрыт.

## Полный список

Для программ, которые поддомены сами не берут, и для VPN, где адреса выбирают вручную.

```text
soundcloud.com
www.soundcloud.com
secure.soundcloud.com
api.soundcloud.com
api-v2.soundcloud.com
api-auth.soundcloud.com
graph.soundcloud.com
dwt.soundcloud.com
on.soundcloud.com
sndcdn.com
a-v2.sndcdn.com
al.sndcdn.com
style.sndcdn.com
wave.sndcdn.com
wis.sndcdn.com
va.sndcdn.com
cf-media.sndcdn.com
cf-hls-media.sndcdn.com
cf-hls-opus-media.sndcdn.com
i.sndcdn.com
i1.sndcdn.com
i2.sndcdn.com
i3.sndcdn.com
i4.sndcdn.com
soundcloud.cloud
assets.web.soundcloud.cloud
playback.media-streaming.soundcloud.cloud
```

- `secure.soundcloud.com` это страница входа. В советах слушателей её нет, но приложение её открывает (`app/soundcloud.rs`).
- `soundcloud.app.goo.gl` советуют добавлять, но это старые короткие ссылки. Сначала проверить, открываются ли они ещё.
- Адреса рекламы и счётчиков из чужих списков не берём: приложению они не нужны.

## Если песни всё равно не грузятся

- **Другая настройка обхода.** У разных провайдеров работают разные. Это делает кнопка «Подобрать».
- **Адреса Amazon CloudFront.** Через него SoundCloud раздаёт часть файлов. Одному слушателю помогли четыре его адреса в `ipset-all.txt`, но
  такие адреса меняются, поэтому в приложение их не записываем.
- **`IPSet Filter` в режиме `any`** в `service.bat` сборки Flowseal. Некоторым помогает, но автор сборки предупреждает, что с ним плохо
  открываются многие другие сайты. Советовать только как проверку, на время.
- **Два обхода сразу мешают друг другу,** VPN и прокси рядом с zapret тоже. Сначала выключить лишнее.

## Куда вписывать

| Программа | Файл |
|---|---|
| Сборка Flowseal | `lists/list-general-user.txt`: он для своих адресов, `list-general.txt` меняет автор |
| GoodbyeDPI | свой файл и ключ `--blacklist` |
| ByeDPI | ничего: через него идёт только то, что отправило приложение |

## Откуда

- [Flowseal, обсуждение 6484](https://github.com/Flowseal/zapret-discord-youtube/discussions/6484) и
  [issue 7449](https://github.com/Flowseal/zapret-discord-youtube/issues/7449): что добавляли слушатели и что помогло.
- [README сборки Flowseal](https://github.com/Flowseal/zapret-discord-youtube#readme): назначение файлов и предупреждение про `any`.
