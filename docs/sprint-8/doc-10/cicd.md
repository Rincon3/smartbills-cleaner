# DOC-10 · Control de versiones y publicación

La versión evaluada tiene 90 archivos en [runtime.sha256](../../../deploy/runtime.sha256) y tres recursos en [web.sha256](../../../deploy/web.sha256). El SHA del commit identifica la revisión completa. El manifiesto identifica el conjunto de ejecución, que puede permanecer idéntico tras editar documentación.

## Procedimiento

1. Evaluar el cambio en una rama. Tras las pruebas, revisar el manifiesto de fuentes contra el paquete de DOC-09. Para cambios de interfaz, comparar también los archivos de dist compilados con VITE_API_URL=/api. Actualizar las huellas solo tras revisar y aprobar las diferencias.
2. [CI](../../../.github/workflows/ci.yml) verifica las fuentes, los archivos compilados, las pruebas unitarias y el control de secretos. Los PDF privados permanecen fuera de Git. La prueba que depende de ellos se ejecuta localmente.
3. Tras integrar en main, esperar CI de push para el SHA exacto. Desde un checkout de confianza con gh y AWS CLI autenticados ejecutar `python3 deploy/promote.py "$(git rev-parse HEAD)"`. Sin --publish avanza el checkout remoto por fast-forward y comprueba los contenedores y HTTPS sin recrearlos. Si el contenido activo difiere, termina con error.
4. Para publicar una revisión nueva y aprobada, ejecutar el mismo comando con --publish en una ventana de mantenimiento. [CD](../../../.github/workflows/cd.yml) ofrece una alternativa manual desde main con el SHA completo y un rol temporal de AWS por OIDC. La variable de entorno AWS_DEPLOY_ROLE_ARN identifica el rol. No se usan claves permanentes. No guardar credenciales en Git. No se publica por push.
5. [Promoción](../../../deploy/promote.py) exige CI exitosa, comprueba main localmente contra GitHub y de nuevo en EC2, serializa con flock y espera SSM. El [script de la instancia](../../../deploy/bootstrap-ec2.sh) verifica contenedores y HTTPS. Si cambian fuentes, prepara imágenes en un directorio aislado y verifica su contenido antes del cambio. Ante fallo de activación intenta volver a las imágenes before-SHA y devuelve error. Confirmar siempre el estado y el contenido activo antes de reintentar. El checkout puede haber avanzado aunque falle la activación.
6. Cambios de esquema, proxy o infraestructura necesitan revisión separada. Las huellas de fuentes y web no certifican igualdad de todas las capas Docker ni sustituyen las pruebas de aceptación. Repetir la aceptación para cambios funcionales.

## Evidencia del ajuste

El [primer control en GitHub](https://github.com/Rincon3/smartbills-cleaner/actions/runs/52332588760) validó el frontend y el manifiesto. Backend registró 70 aprobadas, una omitida y un fallo al intentar leer c66a525 con git show en [emcaliPrecision.test.js](../../../apps/backend/src/services/ocr/emcaliPrecision.test.js#L113). Se habilitó historial completo en el job de backend sin quitar la comparación. La ejecución local con los PDF disponibles aprobó 72/72.

La referencia web de este corte es index-Bo9ShQd6.js, SHA-256 12810682ed83bfa8b089a5277c91cc40e6f452313d62cfebce0caa20fd015561. El manifiesto del paquete evaluado tiene SHA-256 70021a40ce5269a51ec8abd1517b6548ef313ad180412ad4f7f382f61d3857db.

## GitHub Actions con OIDC y ensayo de reversión

El entorno production debe admitir solo la rama main. CD se inicia manualmente con el SHA completo. El modo claims muestra únicamente emisor, audiencia, sujeto y referencia. No contacta con AWS. El modo identity comprueba el rol con STS sin invocar SSM. verify sincroniza el checkout y valida la versión activa. Solo publish permite activar imágenes nuevas. Revisar los cambios del workflow y limitar los permisos de escritura en main antes de habilitar el rol.

El [ensayo](../../../deploy/test-rollback.sh) comparte las funciones de [activación y restauración](../../../deploy/activation.sh) con EC2. Crea dos servicios HTTP de prueba aislados sin red externa, volúmenes de producción, puertos publicados ni secretos. Verifica la respuesta inicial, activa imágenes distintas e induce un fallo tras comprobar que ambas sirven la versión de prueba. Exige un código 1 al rechazar el candidato, salud, identidad de imágenes y respuesta original tras restaurar. Un código 2 indica recuperación incompleta. La prueba se ejecuta en CI. No cubre recuperación de datos, migraciones ni Caddy de producción.
