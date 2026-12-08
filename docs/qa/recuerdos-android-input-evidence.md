# Recuerdos: un toque y dos verificaciones independientes

Código de aplicación: `5a1b07089895bd1c538e01c48b7c52cde33a0cd7`. API 35, cuenta ficticia, pantalla Inicio, mismo control y cinco segundos. Ninguna corrida cambió la aplicación.

| Entrada | Eventos y estado | Pantalla | JUnit |
| --- | --- | --- | --- |
| [UiAutomator](https://github.com/Berserky/Galaxia-de-girasoles/actions/runs/47947603624) | `pointerdown` y `pointerup` para Recuerdos; sin `click`; siguió en Inicio. | Inicio. | Rojo. |
| [Android shell](https://github.com/Berserky/Galaxia-de-girasoles/actions/runs/48169496179) | `pointerdown`, `pointerup` y `click` confiables en el mismo botón. Los dos eventos nativos compartieron marca de tiempo. La ruta y el recuerdo ficticio estaban en el DOM a los 4.088 ms. | Encabezado y tarjeta principal de Recuerdos visibles. El recuerdo ficticio individual no se ve en la captura sin desplazamiento. | Rojo: la búsqueda por texto en accesibilidad nativa no detectó los dos elementos. |

La diferencia observada corresponde a estas dos ejecuciones de prueba, no prueba que el botón esté arreglado en un teléfono real ni libera el candidato. La captura demuestra render visual; no establece que TalkBack anuncie el contenido. Mantener el caso de accesibilidad separado: revisar el árbol nativo, verificar si el nombre aparece como texto o descripción y comprobar su anuncio en un dispositivo o entorno accesible. No convertir el rojo en verde basándose solo en el DOM.

La comprobación auxiliar no requiere otra ejecución de Android: `bash scripts/qa-recuerdos-pixel-evidence.sh after.png` (Tesseract con `eng`). Busca el encabezado de pantalla y el texto principal, no el nombre que también está en la barra. Validada con ambos PNG del emulador y con el archivo de error que tenía extensión PNG. Es una ayuda de diagnóstico, no un control de accesibilidad ni un requisito automático de publicación.
