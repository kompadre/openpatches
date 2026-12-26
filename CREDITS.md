# Credits and Third-Party Licenses

This project is primarily licensed under the MIT License (see the LICENSE file in the root directory). 

It incorporates or bundles the following third-party open-source software components:

1. **MSFA synth engine**
   * **Author:** Raph Levien
   * **License:** Apache License 2.0 (Text included below)

2. **webdx7 build tooling**
   * **Author:** Jari Kleimola
   * **License:** MIT License

3. **Font Awesome Free 7.3.1** (icons; solid set, vendored in `html/vendor/fontawesome/`)
   * **Author:** Fonticons, Inc. — https://fontawesome.com
   * **License:** icons CC BY 4.0, font SIL OFL 1.1, code MIT (`html/vendor/fontawesome/LICENSE.txt`)

---

## Third-Party License Texts

### 1. Apache License, Version 2.0 (MSFA synth engine)

Copyright (c) Raph Levien

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

    http://apache.org

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.

---

### 2. MIT License (webdx7 build tooling)

Copyright (c) Jari Kleimola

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

---

The shared reverb in `src/fx.cc` of the `msfa-engine` repository follows the **Freeverb** design (Jezar at Dreampoint, 2000), eight damped comb filters into four allpasses, with its published tunings. Freeverb was released into the public domain; the implementation here is original code in that shape.
