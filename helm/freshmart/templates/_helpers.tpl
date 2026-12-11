{{- define "freshmart.name" -}}
{{- .Chart.Name -}}
{{- end -}}

{{- define "freshmart.labels" -}}
app.kubernetes.io/name: {{ include "freshmart.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
{{- end -}}

{{- define "freshmart.databaseUrl" -}}
{{- if .Values.database.url -}}
{{ .Values.database.url }}
{{- else -}}
postgres://{{ .Values.database.user }}:{{ .Values.database.password }}@{{ .Release.Name }}-postgres:5432/{{ .Values.database.name }}
{{- end -}}
{{- end -}}

{{- define "freshmart.databaseSecretName" -}}
{{- if .Values.database.existingSecret -}}
{{ .Values.database.existingSecret }}
{{- else -}}
{{ .Release.Name }}-db
{{- end -}}
{{- end -}}
