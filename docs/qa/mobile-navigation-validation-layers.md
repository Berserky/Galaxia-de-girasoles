# Navegación móvil: validar antes de iniciar el emulador

Para decidir si un cambio está listo, avanzar de lo barato y específico a lo integral. Detener la cadena en la primera capa roja y registrar revisión, paso y causa observada. No relanzar la misma matriz si no ha cambiado la hipótesis, el código o el entorno.

| Capa | Qué verifica | Herramienta |
| --- | --- | --- |
| 1. Contrato | Acción existente, destino esperado, reglas de datos y excepciones con fixtures | `npm test` y `node scripts/qa-android-mobile.mjs` |
| 2. Interfaz empacada | Tocar la navegación real y comprobar tanto pestaña activa como contenido de destino visible. Incluye un proveedor externo que no responde. | `node scripts/qa-mobile-navigation-browser.mjs` con Playwright y Chrome |
| 3. Integración nativa | WebView, toque Android, permisos, ciclo de vida, rotación, teclado, cámara, audio y capturas cuando correspondan | Phase 11 y los gates nativos aplicables; primero el caso mínimo cuando se investiga un fallo |
| 4. Validación de versión | Pruebas completas sobre la revisión candidata, evidencia visual y reglas vigentes de promoción | Flujo de release ya definido |

La segunda capa abre el HTML y los scripts realmente empacados en Android. Simula solo el puente y el estado; no usa datos personales ni hace solicitudes externas. No cubre el APK ni certifica WebView. El preflight de Phase 11 evita crear emuladores si una capa rápida detecta una regresión.

Para extenderla a un flujo: definir entrada, resultado visible, datos vacíos, error de dependencia y permisos relevantes. Incorporar la regresión en la capa más temprana capaz de reproducirla. Aplíquese por riesgo: navegación, chat, medios, permisos y después resto del producto. Un verde parcial no implica aprobación de producción.
