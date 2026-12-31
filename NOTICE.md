# Чей это код

SoundCloud Mod, © 2026 LazerProOk1. Лицензия: GNU GPL версии 3 или новее, текст в [LICENSE](LICENSE).
Выпуски до 2.0.1 включительно вышли под MIT и под ней остаются.

## SoundCloud-Desktop

Приложение сделано из [SoundCloud-Desktop](https://github.com/zxcloli666/SoundCloud-Desktop). Его код вышел под MIT,
и для этих частей действует такой текст:

```text
MIT License

Copyright (c) 2025

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## SoundCloud-Core

Правила, по которым приложение ждёт списки от сервера (`desktop/src/lib/list-sync.ts`), взяты из
[SoundCloud-Core](https://github.com/zxcloli666/SoundCloud-Core). Лицензия MIT, текст тот же, а строка об авторе своя:
`Copyright (c) 2026 noname`.

## Набор элементов интерфейса

Папка [desktop/src/ice](desktop/src/ice) — копия `led-ui`, © 2026 LazerProOk1, лицензия MIT. Откуда взяты движения и
значки, написано в [SOURCES.md](desktop/src/ice/SOURCES.md), тексты их лицензий лежат рядом.

## Шрифт Manrope

Файл `desktop/public/fonts/Manrope-Variable.ttf`, © 2019 The Manrope Project Authors, лицензия SIL OFL 1.1. Её текст лежит
рядом: [Manrope-LICENSE.txt](desktop/public/fonts/Manrope-LICENSE.txt).

## Библиотеки

Приложение собрано из нескольких сотен чужих библиотек. Все они и тексты их лицензий перечислены в
[docs/licenses.md](docs/licenses.md).

## Что приложение скачивает само

В установщике этого нет, файлы приходят со страниц авторов:

- модель [GigaAM](https://github.com/salute-developers/GigaAM) в виде
  [gigaam-v4-onnx](https://huggingface.co/istupakov/gigaam-v4-onnx), лицензия MIT: слышит, где поют слова;
- [ONNX Runtime](https://github.com/microsoft/onnxruntime), лицензия MIT: запускает эту модель;
- [yt-dlp](https://github.com/yt-dlp/yt-dlp), условия на его странице.
