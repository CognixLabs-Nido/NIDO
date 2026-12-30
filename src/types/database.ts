export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      accesos_datos_bloqueados: {
        Row: {
          accion: string
          apartados: string[]
          centro_id: string
          id: string
          lector_id: string | null
          leido_en: string
          motivo: string
          motivo_tipo: string
          sujeto_id: string
          sujeto_tipo: Database["public"]["Enums"]["olvido_sujeto_tipo"]
        }
        Insert: {
          accion: string
          apartados: string[]
          centro_id: string
          id?: string
          lector_id?: string | null
          leido_en?: string
          motivo: string
          motivo_tipo: string
          sujeto_id: string
          sujeto_tipo: Database["public"]["Enums"]["olvido_sujeto_tipo"]
        }
        Update: {
          accion?: string
          apartados?: string[]
          centro_id?: string
          id?: string
          lector_id?: string | null
          leido_en?: string
          motivo?: string
          motivo_tipo?: string
          sujeto_id?: string
          sujeto_tipo?: Database["public"]["Enums"]["olvido_sujeto_tipo"]
        }
        Relationships: [
          {
            foreignKeyName: "accesos_datos_bloqueados_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "accesos_datos_bloqueados_lector_id_fkey"
            columns: ["lector_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      acuses_alta: {
        Row: {
          aceptado_en: string
          centro_id: string
          firmante_id: string | null
          id: string
          metodo: string
          nino_id: string
          tipo: string
        }
        Insert: {
          aceptado_en?: string
          centro_id: string
          firmante_id?: string | null
          id?: string
          metodo: string
          nino_id: string
          tipo: string
        }
        Update: {
          aceptado_en?: string
          centro_id?: string
          firmante_id?: string | null
          id?: string
          metodo?: string
          nino_id?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "acuses_alta_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acuses_alta_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      administraciones_medicacion: {
        Row: {
          administrado_en: string
          administrado_por: string
          autorizacion_id: string
          centro_id: string
          confirmado_at: string | null
          confirmado_por: string | null
          created_at: string
          dosis: string
          id: string
          medicamento: string
          nino_id: string
          notas: string | null
        }
        Insert: {
          administrado_en?: string
          administrado_por: string
          autorizacion_id: string
          centro_id: string
          confirmado_at?: string | null
          confirmado_por?: string | null
          created_at?: string
          dosis: string
          id?: string
          medicamento: string
          nino_id: string
          notas?: string | null
        }
        Update: {
          administrado_en?: string
          administrado_por?: string
          autorizacion_id?: string
          centro_id?: string
          confirmado_at?: string | null
          confirmado_por?: string | null
          created_at?: string
          dosis?: string
          id?: string
          medicamento?: string
          nino_id?: string
          notas?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "administraciones_medicacion_administrado_por_fkey"
            columns: ["administrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "administraciones_medicacion_autorizacion_id_fkey"
            columns: ["autorizacion_id"]
            isOneToOne: false
            referencedRelation: "autorizaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "administraciones_medicacion_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "administraciones_medicacion_confirmado_por_fkey"
            columns: ["confirmado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "administraciones_medicacion_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      agendas_diarias: {
        Row: {
          created_at: string
          estado_general:
            | Database["public"]["Enums"]["estado_general_agenda"]
            | null
          fecha: string
          humor: Database["public"]["Enums"]["humor_agenda"] | null
          id: string
          nino_id: string
          observaciones_generales: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          estado_general?:
            | Database["public"]["Enums"]["estado_general_agenda"]
            | null
          fecha: string
          humor?: Database["public"]["Enums"]["humor_agenda"] | null
          id?: string
          nino_id: string
          observaciones_generales?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          estado_general?:
            | Database["public"]["Enums"]["estado_general_agenda"]
            | null
          fecha?: string
          humor?: Database["public"]["Enums"]["humor_agenda"] | null
          id?: string
          nino_id?: string
          observaciones_generales?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "agendas_diarias_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      anuncios: {
        Row: {
          ambito: Database["public"]["Enums"]["ambito_anuncio"]
          aula_id: string | null
          autor_id: string
          centro_id: string
          contenido: string
          created_at: string
          erroneo: boolean
          id: string
          titulo: string
          updated_at: string
        }
        Insert: {
          ambito: Database["public"]["Enums"]["ambito_anuncio"]
          aula_id?: string | null
          autor_id: string
          centro_id: string
          contenido: string
          created_at?: string
          erroneo?: boolean
          id?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          ambito?: Database["public"]["Enums"]["ambito_anuncio"]
          aula_id?: string | null
          autor_id?: string
          centro_id?: string
          contenido?: string
          created_at?: string
          erroneo?: boolean
          id?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "anuncios_aula_id_fkey"
            columns: ["aula_id"]
            isOneToOne: false
            referencedRelation: "aulas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anuncios_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "anuncios_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
        ]
      }
      asignacion_concepto: {
        Row: {
          cantidad_default: number
          centro_id: string
          concepto_id: string
          created_at: string
          deleted_at: string | null
          familia_id: string | null
          id: string
          importe_override_centimos: number | null
          nino_id: string | null
          origen: string
          porcentaje_override_bp: number | null
          updated_at: string
          vigencia_desde: string | null
          vigencia_hasta: string | null
        }
        Insert: {
          cantidad_default: number
          centro_id: string
          concepto_id: string
          created_at?: string
          deleted_at?: string | null
          familia_id?: string | null
          id?: string
          importe_override_centimos?: number | null
          nino_id?: string | null
          origen: string
          porcentaje_override_bp?: number | null
          updated_at?: string
          vigencia_desde?: string | null
          vigencia_hasta?: string | null
        }
        Update: {
          cantidad_default?: number
          centro_id?: string
          concepto_id?: string
          created_at?: string
          deleted_at?: string | null
          familia_id?: string | null
          id?: string
          importe_override_centimos?: number | null
          nino_id?: string | null
          origen?: string
          porcentaje_override_bp?: number | null
          updated_at?: string
          vigencia_desde?: string | null
          vigencia_hasta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "asignacion_concepto_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asignacion_concepto_concepto_id_fkey"
            columns: ["concepto_id"]
            isOneToOne: false
            referencedRelation: "conceptos_cobro"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asignacion_concepto_familia_id_fkey"
            columns: ["familia_id"]
            isOneToOne: false
            referencedRelation: "familias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asignacion_concepto_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      asistencias: {
        Row: {
          created_at: string
          estado: Database["public"]["Enums"]["estado_asistencia"]
          fecha: string
          hora_llegada: string | null
          id: string
          nino_id: string
          observaciones: string | null
          registrada_por: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          estado: Database["public"]["Enums"]["estado_asistencia"]
          fecha: string
          hora_llegada?: string | null
          id?: string
          nino_id: string
          observaciones?: string | null
          registrada_por?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          estado?: Database["public"]["Enums"]["estado_asistencia"]
          fecha?: string
          hora_llegada?: string | null
          id?: string
          nino_id?: string
          observaciones?: string | null
          registrada_por?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "asistencias_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "asistencias_registrada_por_fkey"
            columns: ["registrada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_log: {
        Row: {
          accion: Database["public"]["Enums"]["audit_accion"]
          actor_sistema: string | null
          centro_id: string | null
          id: string
          registro_id: string | null
          tabla: string
          ts: string
          usuario_id: string | null
          valores_antes: Json | null
          valores_despues: Json | null
        }
        Insert: {
          accion: Database["public"]["Enums"]["audit_accion"]
          actor_sistema?: string | null
          centro_id?: string | null
          id?: string
          registro_id?: string | null
          tabla: string
          ts?: string
          usuario_id?: string | null
          valores_antes?: Json | null
          valores_despues?: Json | null
        }
        Update: {
          accion?: Database["public"]["Enums"]["audit_accion"]
          actor_sistema?: string | null
          centro_id?: string | null
          id?: string
          registro_id?: string | null
          tabla?: string
          ts?: string
          usuario_id?: string | null
          valores_antes?: Json | null
          valores_despues?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_log_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      aulas: {
        Row: {
          centro_id: string
          created_at: string
          deleted_at: string | null
          descripcion: string | null
          id: string
          nombre: string
          updated_at: string
        }
        Insert: {
          centro_id: string
          created_at?: string
          deleted_at?: string | null
          descripcion?: string | null
          id?: string
          nombre: string
          updated_at?: string
        }
        Update: {
          centro_id?: string
          created_at?: string
          deleted_at?: string | null
          descripcion?: string | null
          id?: string
          nombre?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "aulas_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
        ]
      }
      aulas_curso: {
        Row: {
          aula_id: string
          capacidad: number
          centro_id: string
          created_at: string
          curso_academico_id: string
          id: string
          tramo_edad: number[]
          updated_at: string
        }
        Insert: {
          aula_id: string
          capacidad?: number
          centro_id: string
          created_at?: string
          curso_academico_id: string
          id?: string
          tramo_edad: number[]
          updated_at?: string
        }
        Update: {
          aula_id?: string
          capacidad?: number
          centro_id?: string
          created_at?: string
          curso_academico_id?: string
          id?: string
          tramo_edad?: number[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "aulas_curso_aula_id_fkey"
            columns: ["aula_id"]
            isOneToOne: false
            referencedRelation: "aulas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aulas_curso_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "aulas_curso_curso_academico_id_fkey"
            columns: ["curso_academico_id"]
            isOneToOne: false
            referencedRelation: "cursos_academicos"
            referencedColumns: ["id"]
          },
        ]
      }
      ausencias: {
        Row: {
          created_at: string
          descripcion: string | null
          fecha_fin: string
          fecha_inicio: string
          id: string
          motivo: Database["public"]["Enums"]["motivo_ausencia"]
          nino_id: string
          reportada_por: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          descripcion?: string | null
          fecha_fin: string
          fecha_inicio: string
          id?: string
          motivo: Database["public"]["Enums"]["motivo_ausencia"]
          nino_id: string
          reportada_por?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          descripcion?: string | null
          fecha_fin?: string
          fecha_inicio?: string
          id?: string
          motivo?: Database["public"]["Enums"]["motivo_ausencia"]
          nino_id?: string
          reportada_por?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ausencias_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ausencias_reportada_por_fkey"
            columns: ["reportada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      auth_attempts: {
        Row: {
          created_at: string
          email_hash: string
          id: string
          ip_hash: string
          success: boolean
        }
        Insert: {
          created_at?: string
          email_hash: string
          id?: string
          ip_hash: string
          success: boolean
        }
        Update: {
          created_at?: string
          email_hash?: string
          id?: string
          ip_hash?: string
          success?: boolean
        }
        Relationships: []
      }
      autorizaciones: {
        Row: {
          ambito: Database["public"]["Enums"]["autorizacion_ambito"] | null
          archivada_at: string | null
          archivada_por: string | null
          aula_id: string | null
          centro_id: string
          creado_por: string
          created_at: string
          datos: Json
          es_plantilla: boolean
          estado: Database["public"]["Enums"]["autorizacion_estado"]
          evento_id: string | null
          firmantes_requeridos: Database["public"]["Enums"]["politica_firmantes"]
          id: string
          nino_id: string | null
          plantilla_id: string | null
          texto: string
          texto_definitivo: boolean
          texto_version: string
          tipo: Database["public"]["Enums"]["tipo_autorizacion"]
          titulo: string
          updated_at: string
          vigencia_desde: string | null
          vigencia_hasta: string | null
        }
        Insert: {
          ambito?: Database["public"]["Enums"]["autorizacion_ambito"] | null
          archivada_at?: string | null
          archivada_por?: string | null
          aula_id?: string | null
          centro_id: string
          creado_por: string
          created_at?: string
          datos?: Json
          es_plantilla?: boolean
          estado?: Database["public"]["Enums"]["autorizacion_estado"]
          evento_id?: string | null
          firmantes_requeridos?: Database["public"]["Enums"]["politica_firmantes"]
          id?: string
          nino_id?: string | null
          plantilla_id?: string | null
          texto: string
          texto_definitivo?: boolean
          texto_version?: string
          tipo: Database["public"]["Enums"]["tipo_autorizacion"]
          titulo: string
          updated_at?: string
          vigencia_desde?: string | null
          vigencia_hasta?: string | null
        }
        Update: {
          ambito?: Database["public"]["Enums"]["autorizacion_ambito"] | null
          archivada_at?: string | null
          archivada_por?: string | null
          aula_id?: string | null
          centro_id?: string
          creado_por?: string
          created_at?: string
          datos?: Json
          es_plantilla?: boolean
          estado?: Database["public"]["Enums"]["autorizacion_estado"]
          evento_id?: string | null
          firmantes_requeridos?: Database["public"]["Enums"]["politica_firmantes"]
          id?: string
          nino_id?: string | null
          plantilla_id?: string | null
          texto?: string
          texto_definitivo?: boolean
          texto_version?: string
          tipo?: Database["public"]["Enums"]["tipo_autorizacion"]
          titulo?: string
          updated_at?: string
          vigencia_desde?: string | null
          vigencia_hasta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "autorizaciones_archivada_por_fkey"
            columns: ["archivada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "autorizaciones_aula_id_fkey"
            columns: ["aula_id"]
            isOneToOne: false
            referencedRelation: "aulas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "autorizaciones_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "autorizaciones_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "autorizaciones_evento_id_fkey"
            columns: ["evento_id"]
            isOneToOne: false
            referencedRelation: "eventos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "autorizaciones_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "autorizaciones_plantilla_id_fkey"
            columns: ["plantilla_id"]
            isOneToOne: false
            referencedRelation: "autorizaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      avisos_plataforma: {
        Row: {
          clave: string
          detalle: string
          id: string
          primero_en: string
          resuelto_en: string | null
          resuelto_por: string | null
          tipo: string
          ultimo_en: string
          veces: number
        }
        Insert: {
          clave: string
          detalle: string
          id?: string
          primero_en: string
          resuelto_en?: string | null
          resuelto_por?: string | null
          tipo: string
          ultimo_en: string
          veces: number
        }
        Update: {
          clave?: string
          detalle?: string
          id?: string
          primero_en?: string
          resuelto_en?: string | null
          resuelto_por?: string | null
          tipo?: string
          ultimo_en?: string
          veces?: number
        }
        Relationships: []
      }
      beca_comedor_desborde: {
        Row: {
          anio: number
          beca_total_centimos: number
          centro_id: string
          created_at: string
          cuota_total_centimos: number
          estado: Database["public"]["Enums"]["beca_desborde_estado"]
          exceso_centimos: number
          familia_id: string
          id: string
          mes: number
          origen: string
          recibo_id: string
          resuelto_at: string | null
          resuelto_por: string | null
          updated_at: string
          via: Database["public"]["Enums"]["beca_desborde_via"] | null
        }
        Insert: {
          anio: number
          beca_total_centimos: number
          centro_id: string
          created_at?: string
          cuota_total_centimos: number
          estado?: Database["public"]["Enums"]["beca_desborde_estado"]
          exceso_centimos: number
          familia_id: string
          id?: string
          mes: number
          origen?: string
          recibo_id: string
          resuelto_at?: string | null
          resuelto_por?: string | null
          updated_at?: string
          via?: Database["public"]["Enums"]["beca_desborde_via"] | null
        }
        Update: {
          anio?: number
          beca_total_centimos?: number
          centro_id?: string
          created_at?: string
          cuota_total_centimos?: number
          estado?: Database["public"]["Enums"]["beca_desborde_estado"]
          exceso_centimos?: number
          familia_id?: string
          id?: string
          mes?: number
          origen?: string
          recibo_id?: string
          resuelto_at?: string | null
          resuelto_por?: string | null
          updated_at?: string
          via?: Database["public"]["Enums"]["beca_desborde_via"] | null
        }
        Relationships: [
          {
            foreignKeyName: "beca_comedor_desborde_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beca_comedor_desborde_familia_id_fkey"
            columns: ["familia_id"]
            isOneToOne: false
            referencedRelation: "familias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beca_comedor_desborde_recibo_id_fkey"
            columns: ["recibo_id"]
            isOneToOne: false
            referencedRelation: "recibos"
            referencedColumns: ["id"]
          },
        ]
      }
      beca_comedor_elegibilidad: {
        Row: {
          activa: boolean
          centro_id: string
          created_at: string
          created_by: string | null
          curso_academico_id: string
          fecha_alta: string
          fecha_baja: string | null
          id: string
          nino_id: string
          updated_at: string
        }
        Insert: {
          activa?: boolean
          centro_id: string
          created_at?: string
          created_by?: string | null
          curso_academico_id: string
          fecha_alta?: string
          fecha_baja?: string | null
          id?: string
          nino_id: string
          updated_at?: string
        }
        Update: {
          activa?: boolean
          centro_id?: string
          created_at?: string
          created_by?: string | null
          curso_academico_id?: string
          fecha_alta?: string
          fecha_baja?: string | null
          id?: string
          nino_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "beca_comedor_elegibilidad_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beca_comedor_elegibilidad_curso_academico_id_fkey"
            columns: ["curso_academico_id"]
            isOneToOne: false
            referencedRelation: "cursos_academicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beca_comedor_elegibilidad_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      beca_comedor_tramo: {
        Row: {
          anio_aplicacion: number
          anio_correspondiente: number
          aplicada_en_recibo_id: string | null
          centro_id: string
          created_at: string
          created_by: string | null
          curso_academico_id: string
          estado: Database["public"]["Enums"]["beca_tramo_estado"]
          id: string
          importe_centimos: number
          mes_aplicacion: number
          mes_correspondiente: number
          nino_id: string
          origen: Database["public"]["Enums"]["beca_tramo_origen"]
          tramo_padre_id: string | null
          updated_at: string
        }
        Insert: {
          anio_aplicacion: number
          anio_correspondiente: number
          aplicada_en_recibo_id?: string | null
          centro_id: string
          created_at?: string
          created_by?: string | null
          curso_academico_id: string
          estado?: Database["public"]["Enums"]["beca_tramo_estado"]
          id?: string
          importe_centimos: number
          mes_aplicacion: number
          mes_correspondiente: number
          nino_id: string
          origen?: Database["public"]["Enums"]["beca_tramo_origen"]
          tramo_padre_id?: string | null
          updated_at?: string
        }
        Update: {
          anio_aplicacion?: number
          anio_correspondiente?: number
          aplicada_en_recibo_id?: string | null
          centro_id?: string
          created_at?: string
          created_by?: string | null
          curso_academico_id?: string
          estado?: Database["public"]["Enums"]["beca_tramo_estado"]
          id?: string
          importe_centimos?: number
          mes_aplicacion?: number
          mes_correspondiente?: number
          nino_id?: string
          origen?: Database["public"]["Enums"]["beca_tramo_origen"]
          tramo_padre_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "beca_comedor_tramo_aplicada_en_recibo_id_fkey"
            columns: ["aplicada_en_recibo_id"]
            isOneToOne: false
            referencedRelation: "recibos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beca_comedor_tramo_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beca_comedor_tramo_curso_academico_id_fkey"
            columns: ["curso_academico_id"]
            isOneToOne: false
            referencedRelation: "cursos_academicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beca_comedor_tramo_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beca_comedor_tramo_tramo_padre_id_fkey"
            columns: ["tramo_padre_id"]
            isOneToOne: false
            referencedRelation: "beca_comedor_tramo"
            referencedColumns: ["id"]
          },
        ]
      }
      beca_comedor_transferencia: {
        Row: {
          anio: number
          centro_id: string
          created_at: string
          estado: Database["public"]["Enums"]["beca_transferencia_estado"]
          familia_id: string
          id: string
          importe_centimos: number
          mes: number
          origen: string
          realizada_at: string | null
          realizada_por: string | null
          recibo_id: string | null
          updated_at: string
        }
        Insert: {
          anio: number
          centro_id: string
          created_at?: string
          estado?: Database["public"]["Enums"]["beca_transferencia_estado"]
          familia_id: string
          id?: string
          importe_centimos: number
          mes: number
          origen?: string
          realizada_at?: string | null
          realizada_por?: string | null
          recibo_id?: string | null
          updated_at?: string
        }
        Update: {
          anio?: number
          centro_id?: string
          created_at?: string
          estado?: Database["public"]["Enums"]["beca_transferencia_estado"]
          familia_id?: string
          id?: string
          importe_centimos?: number
          mes?: number
          origen?: string
          realizada_at?: string | null
          realizada_por?: string | null
          recibo_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "beca_comedor_transferencia_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beca_comedor_transferencia_familia_id_fkey"
            columns: ["familia_id"]
            isOneToOne: false
            referencedRelation: "familias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "beca_comedor_transferencia_recibo_id_fkey"
            columns: ["recibo_id"]
            isOneToOne: false
            referencedRelation: "recibos"
            referencedColumns: ["id"]
          },
        ]
      }
      biberones: {
        Row: {
          agenda_id: string
          cantidad_ml: number
          created_at: string
          hora: string
          id: string
          observaciones: string | null
          tipo: Database["public"]["Enums"]["tipo_biberon"]
          tomado_completo: boolean
          updated_at: string
        }
        Insert: {
          agenda_id: string
          cantidad_ml: number
          created_at?: string
          hora: string
          id?: string
          observaciones?: string | null
          tipo: Database["public"]["Enums"]["tipo_biberon"]
          tomado_completo: boolean
          updated_at?: string
        }
        Update: {
          agenda_id?: string
          cantidad_ml?: number
          created_at?: string
          hora?: string
          id?: string
          observaciones?: string | null
          tipo?: Database["public"]["Enums"]["tipo_biberon"]
          tomado_completo?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "biberones_agenda_id_fkey"
            columns: ["agenda_id"]
            isOneToOne: false
            referencedRelation: "agendas_diarias"
            referencedColumns: ["id"]
          },
        ]
      }
      cambios_pendientes: {
        Row: {
          aplicando_desde: string | null
          campo: string | null
          centro_id: string
          created_at: string
          decided_at: string | null
          entidad: string
          estado: Database["public"]["Enums"]["estado_cambio_pendiente"]
          fallo_aplicar_at: string | null
          fallo_aplicar_motivo: string | null
          id: string
          invita_tutor2: boolean | null
          nino_id: string
          payload: Json | null
          registro_id: string
          revisado_por: string | null
          solicitado_por: string
          valor_propuesto: Json | null
        }
        Insert: {
          aplicando_desde?: string | null
          campo?: string | null
          centro_id: string
          created_at?: string
          decided_at?: string | null
          entidad: string
          estado?: Database["public"]["Enums"]["estado_cambio_pendiente"]
          fallo_aplicar_at?: string | null
          fallo_aplicar_motivo?: string | null
          id?: string
          invita_tutor2?: boolean | null
          nino_id: string
          payload?: Json | null
          registro_id: string
          revisado_por?: string | null
          solicitado_por: string
          valor_propuesto?: Json | null
        }
        Update: {
          aplicando_desde?: string | null
          campo?: string | null
          centro_id?: string
          created_at?: string
          decided_at?: string | null
          entidad?: string
          estado?: Database["public"]["Enums"]["estado_cambio_pendiente"]
          fallo_aplicar_at?: string | null
          fallo_aplicar_motivo?: string | null
          id?: string
          invita_tutor2?: boolean | null
          nino_id?: string
          payload?: Json | null
          registro_id?: string
          revisado_por?: string | null
          solicitado_por?: string
          valor_propuesto?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "cambios_pendientes_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cambios_pendientes_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cambios_pendientes_revisado_por_fkey"
            columns: ["revisado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cambios_pendientes_solicitado_por_fkey"
            columns: ["solicitado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      campanas_informe: {
        Row: {
          centro_id: string
          created_at: string
          created_by: string
          curso_academico_id: string
          estado: Database["public"]["Enums"]["estado_campana_informe"]
          fecha_limite: string
          id: string
          periodo: Database["public"]["Enums"]["periodo_informe"]
          updated_at: string
        }
        Insert: {
          centro_id: string
          created_at?: string
          created_by: string
          curso_academico_id: string
          estado?: Database["public"]["Enums"]["estado_campana_informe"]
          fecha_limite: string
          id?: string
          periodo: Database["public"]["Enums"]["periodo_informe"]
          updated_at?: string
        }
        Update: {
          centro_id?: string
          created_at?: string
          created_by?: string
          curso_academico_id?: string
          estado?: Database["public"]["Enums"]["estado_campana_informe"]
          fecha_limite?: string
          id?: string
          periodo?: Database["public"]["Enums"]["periodo_informe"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "campanas_informe_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campanas_informe_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "campanas_informe_curso_academico_id_fkey"
            columns: ["curso_academico_id"]
            isOneToOne: false
            referencedRelation: "cursos_academicos"
            referencedColumns: ["id"]
          },
        ]
      }
      centros: {
        Row: {
          bic_acreedor: string | null
          created_at: string
          deleted_at: string | null
          direccion: string
          email_contacto: string
          iban_acreedor_cifrado: string | null
          id: string
          identificador_acreedor: string | null
          idioma_default: string
          logo_url: string | null
          nombre: string
          telefono: string
          updated_at: string
          web: string | null
        }
        Insert: {
          bic_acreedor?: string | null
          created_at?: string
          deleted_at?: string | null
          direccion: string
          email_contacto: string
          iban_acreedor_cifrado?: string | null
          id?: string
          identificador_acreedor?: string | null
          idioma_default?: string
          logo_url?: string | null
          nombre: string
          telefono: string
          updated_at?: string
          web?: string | null
        }
        Update: {
          bic_acreedor?: string | null
          created_at?: string
          deleted_at?: string | null
          direccion?: string
          email_contacto?: string
          iban_acreedor_cifrado?: string | null
          id?: string
          identificador_acreedor?: string | null
          idioma_default?: string
          logo_url?: string | null
          nombre?: string
          telefono?: string
          updated_at?: string
          web?: string | null
        }
        Relationships: []
      }
      cierre_mensual: {
        Row: {
          anio: number
          centro_id: string
          cerrado_at: string
          cerrado_por: string
          created_at: string
          id: string
          mes: number
        }
        Insert: {
          anio: number
          centro_id: string
          cerrado_at?: string
          cerrado_por: string
          created_at?: string
          id?: string
          mes: number
        }
        Update: {
          anio?: number
          centro_id?: string
          cerrado_at?: string
          cerrado_por?: string
          created_at?: string
          id?: string
          mes?: number
        }
        Relationships: [
          {
            foreignKeyName: "cierre_mensual_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cierre_mensual_cerrado_por_fkey"
            columns: ["cerrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      cita_invitados: {
        Row: {
          centro_id: string
          cita_id: string
          comentario: string | null
          created_at: string
          estado: Database["public"]["Enums"]["rsvp_estado"]
          id: string
          nombre_externo: string | null
          respondido_at: string | null
          respondido_por: string | null
          updated_at: string
          usuario_id: string | null
        }
        Insert: {
          centro_id: string
          cita_id: string
          comentario?: string | null
          created_at?: string
          estado?: Database["public"]["Enums"]["rsvp_estado"]
          id?: string
          nombre_externo?: string | null
          respondido_at?: string | null
          respondido_por?: string | null
          updated_at?: string
          usuario_id?: string | null
        }
        Update: {
          centro_id?: string
          cita_id?: string
          comentario?: string | null
          created_at?: string
          estado?: Database["public"]["Enums"]["rsvp_estado"]
          id?: string
          nombre_externo?: string | null
          respondido_at?: string | null
          respondido_por?: string | null
          updated_at?: string
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cita_invitados_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cita_invitados_cita_id_fkey"
            columns: ["cita_id"]
            isOneToOne: false
            referencedRelation: "citas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cita_invitados_respondido_por_fkey"
            columns: ["respondido_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cita_invitados_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      citas: {
        Row: {
          aula_id: string | null
          centro_id: string
          created_at: string
          descripcion: string | null
          estado: Database["public"]["Enums"]["cita_estado"]
          fecha: string
          hora_fin: string | null
          hora_inicio: string
          id: string
          lugar: string | null
          nino_id: string | null
          organizador_id: string
          tipo: Database["public"]["Enums"]["tipo_cita"]
          titulo: string
          updated_at: string
        }
        Insert: {
          aula_id?: string | null
          centro_id: string
          created_at?: string
          descripcion?: string | null
          estado?: Database["public"]["Enums"]["cita_estado"]
          fecha: string
          hora_fin?: string | null
          hora_inicio: string
          id?: string
          lugar?: string | null
          nino_id?: string | null
          organizador_id: string
          tipo: Database["public"]["Enums"]["tipo_cita"]
          titulo: string
          updated_at?: string
        }
        Update: {
          aula_id?: string | null
          centro_id?: string
          created_at?: string
          descripcion?: string | null
          estado?: Database["public"]["Enums"]["cita_estado"]
          fecha?: string
          hora_fin?: string | null
          hora_inicio?: string
          id?: string
          lugar?: string | null
          nino_id?: string | null
          organizador_id?: string
          tipo?: Database["public"]["Enums"]["tipo_cita"]
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "citas_aula_id_fkey"
            columns: ["aula_id"]
            isOneToOne: false
            referencedRelation: "aulas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "citas_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "citas_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "citas_organizador_id_fkey"
            columns: ["organizador_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      comidas: {
        Row: {
          agenda_id: string
          cantidad: Database["public"]["Enums"]["cantidad_comida"]
          created_at: string
          descripcion: string | null
          hora: string | null
          id: string
          menu_dia_id: string | null
          momento: Database["public"]["Enums"]["momento_comida"]
          observaciones: string | null
          updated_at: string
        }
        Insert: {
          agenda_id: string
          cantidad: Database["public"]["Enums"]["cantidad_comida"]
          created_at?: string
          descripcion?: string | null
          hora?: string | null
          id?: string
          menu_dia_id?: string | null
          momento: Database["public"]["Enums"]["momento_comida"]
          observaciones?: string | null
          updated_at?: string
        }
        Update: {
          agenda_id?: string
          cantidad?: Database["public"]["Enums"]["cantidad_comida"]
          created_at?: string
          descripcion?: string | null
          hora?: string | null
          id?: string
          menu_dia_id?: string | null
          momento?: Database["public"]["Enums"]["momento_comida"]
          observaciones?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "comidas_agenda_id_fkey"
            columns: ["agenda_id"]
            isOneToOne: false
            referencedRelation: "agendas_diarias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "comidas_menu_dia_id_fkey"
            columns: ["menu_dia_id"]
            isOneToOne: false
            referencedRelation: "menu_dia"
            referencedColumns: ["id"]
          },
        ]
      }
      conceptos_cobro: {
        Row: {
          activo: boolean
          ambito: string
          aplicacion: string
          centro_id: string
          concepto_base_id: string | null
          created_at: string
          deleted_at: string | null
          id: string
          importe_centimos: number | null
          nombre: string
          porcentaje_bp: number | null
          servicio: Database["public"]["Enums"]["servicio_diario"] | null
          signo: number
          tarifa_por_anio_nacimiento: boolean
          tipo_concepto: Database["public"]["Enums"]["tipo_concepto"]
          tipo_valor: string
          updated_at: string
        }
        Insert: {
          activo?: boolean
          ambito: string
          aplicacion: string
          centro_id: string
          concepto_base_id?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          importe_centimos?: number | null
          nombre: string
          porcentaje_bp?: number | null
          servicio?: Database["public"]["Enums"]["servicio_diario"] | null
          signo: number
          tarifa_por_anio_nacimiento?: boolean
          tipo_concepto: Database["public"]["Enums"]["tipo_concepto"]
          tipo_valor: string
          updated_at?: string
        }
        Update: {
          activo?: boolean
          ambito?: string
          aplicacion?: string
          centro_id?: string
          concepto_base_id?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          importe_centimos?: number | null
          nombre?: string
          porcentaje_bp?: number | null
          servicio?: Database["public"]["Enums"]["servicio_diario"] | null
          signo?: number
          tarifa_por_anio_nacimiento?: boolean
          tipo_concepto?: Database["public"]["Enums"]["tipo_concepto"]
          tipo_valor?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "conceptos_cobro_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conceptos_cobro_concepto_base_id_fkey"
            columns: ["concepto_base_id"]
            isOneToOne: false
            referencedRelation: "conceptos_cobro"
            referencedColumns: ["id"]
          },
        ]
      }
      confirmaciones_evento: {
        Row: {
          comentario: string | null
          confirmado_at: string
          confirmado_por: string
          created_at: string
          estado: Database["public"]["Enums"]["confirmacion_estado"]
          evento_id: string
          id: string
          nino_id: string
          updated_at: string
        }
        Insert: {
          comentario?: string | null
          confirmado_at?: string
          confirmado_por: string
          created_at?: string
          estado: Database["public"]["Enums"]["confirmacion_estado"]
          evento_id: string
          id?: string
          nino_id: string
          updated_at?: string
        }
        Update: {
          comentario?: string | null
          confirmado_at?: string
          confirmado_por?: string
          created_at?: string
          estado?: Database["public"]["Enums"]["confirmacion_estado"]
          evento_id?: string
          id?: string
          nino_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "confirmaciones_evento_confirmado_por_fkey"
            columns: ["confirmado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "confirmaciones_evento_evento_id_fkey"
            columns: ["evento_id"]
            isOneToOne: false
            referencedRelation: "eventos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "confirmaciones_evento_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      consentimientos: {
        Row: {
          aceptado_en: string
          created_at: string
          id: string
          ip_address: unknown
          metodo_firma: Database["public"]["Enums"]["firma_metodo"]
          nino_id: string | null
          revocado_en: string | null
          tipo: Database["public"]["Enums"]["consentimiento_tipo"]
          user_agent: string | null
          usuario_id: string
          version: string
        }
        Insert: {
          aceptado_en?: string
          created_at?: string
          id?: string
          ip_address?: unknown
          metodo_firma: Database["public"]["Enums"]["firma_metodo"]
          nino_id?: string | null
          revocado_en?: string | null
          tipo: Database["public"]["Enums"]["consentimiento_tipo"]
          user_agent?: string | null
          usuario_id: string
          version: string
        }
        Update: {
          aceptado_en?: string
          created_at?: string
          id?: string
          ip_address?: unknown
          metodo_firma?: Database["public"]["Enums"]["firma_metodo"]
          nino_id?: string | null
          revocado_en?: string | null
          tipo?: Database["public"]["Enums"]["consentimiento_tipo"]
          user_agent?: string | null
          usuario_id?: string
          version?: string
        }
        Relationships: [
          {
            foreignKeyName: "consentimientos_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consentimientos_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      conversaciones: {
        Row: {
          admin_id: string | null
          centro_id: string
          created_at: string
          expires_at: string | null
          id: string
          last_message_at: string | null
          nino_id: string | null
          tipo_conversacion: Database["public"]["Enums"]["tipo_conversacion"]
          tutor_id: string | null
          updated_at: string
        }
        Insert: {
          admin_id?: string | null
          centro_id: string
          created_at?: string
          expires_at?: string | null
          id?: string
          last_message_at?: string | null
          nino_id?: string | null
          tipo_conversacion?: Database["public"]["Enums"]["tipo_conversacion"]
          tutor_id?: string | null
          updated_at?: string
        }
        Update: {
          admin_id?: string | null
          centro_id?: string
          created_at?: string
          expires_at?: string | null
          id?: string
          last_message_at?: string | null
          nino_id?: string | null
          tipo_conversacion?: Database["public"]["Enums"]["tipo_conversacion"]
          tutor_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "conversaciones_admin_id_fkey"
            columns: ["admin_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversaciones_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversaciones_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: true
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "conversaciones_tutor_id_fkey"
            columns: ["tutor_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      cursos_academicos: {
        Row: {
          centro_id: string
          created_at: string
          deleted_at: string | null
          estado: Database["public"]["Enums"]["curso_estado"]
          fecha_fin: string
          fecha_inicio: string
          id: string
          nombre: string
          updated_at: string
        }
        Insert: {
          centro_id: string
          created_at?: string
          deleted_at?: string | null
          estado?: Database["public"]["Enums"]["curso_estado"]
          fecha_fin: string
          fecha_inicio: string
          id?: string
          nombre: string
          updated_at?: string
        }
        Update: {
          centro_id?: string
          created_at?: string
          deleted_at?: string | null
          estado?: Database["public"]["Enums"]["curso_estado"]
          fecha_fin?: string
          fecha_inicio?: string
          id?: string
          nombre?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cursos_academicos_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
        ]
      }
      datos_pedagogicos_nino: {
        Row: {
          alimentacion_observaciones: string | null
          control_esfinteres:
            | Database["public"]["Enums"]["control_esfinteres"]
            | null
          control_esfinteres_observaciones: string | null
          created_at: string
          deleted_at: string | null
          id: string
          idiomas_casa: string[]
          lactancia_estado:
            | Database["public"]["Enums"]["lactancia_estado"]
            | null
          lactancia_observaciones: string | null
          nino_id: string
          siesta_horario_habitual: string | null
          siesta_numero_diario: number | null
          siesta_observaciones: string | null
          tiene_hermanos_en_centro: boolean
          tipo_alimentacion:
            | Database["public"]["Enums"]["tipo_alimentacion"]
            | null
          updated_at: string
        }
        Insert: {
          alimentacion_observaciones?: string | null
          control_esfinteres?:
            | Database["public"]["Enums"]["control_esfinteres"]
            | null
          control_esfinteres_observaciones?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          idiomas_casa: string[]
          lactancia_estado?:
            | Database["public"]["Enums"]["lactancia_estado"]
            | null
          lactancia_observaciones?: string | null
          nino_id: string
          siesta_horario_habitual?: string | null
          siesta_numero_diario?: number | null
          siesta_observaciones?: string | null
          tiene_hermanos_en_centro?: boolean
          tipo_alimentacion?:
            | Database["public"]["Enums"]["tipo_alimentacion"]
            | null
          updated_at?: string
        }
        Update: {
          alimentacion_observaciones?: string | null
          control_esfinteres?:
            | Database["public"]["Enums"]["control_esfinteres"]
            | null
          control_esfinteres_observaciones?: string | null
          created_at?: string
          deleted_at?: string | null
          id?: string
          idiomas_casa?: string[]
          lactancia_estado?:
            | Database["public"]["Enums"]["lactancia_estado"]
            | null
          lactancia_observaciones?: string | null
          nino_id?: string
          siesta_horario_habitual?: string | null
          siesta_numero_diario?: number | null
          siesta_observaciones?: string | null
          tiene_hermanos_en_centro?: boolean
          tipo_alimentacion?:
            | Database["public"]["Enums"]["tipo_alimentacion"]
            | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "datos_pedagogicos_nino_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: true
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      deposiciones: {
        Row: {
          agenda_id: string
          cantidad: Database["public"]["Enums"]["cantidad_deposicion"]
          consistencia:
            | Database["public"]["Enums"]["consistencia_deposicion"]
            | null
          created_at: string
          hora: string | null
          id: string
          observaciones: string | null
          tipo: Database["public"]["Enums"]["tipo_deposicion"]
          updated_at: string
        }
        Insert: {
          agenda_id: string
          cantidad: Database["public"]["Enums"]["cantidad_deposicion"]
          consistencia?:
            | Database["public"]["Enums"]["consistencia_deposicion"]
            | null
          created_at?: string
          hora?: string | null
          id?: string
          observaciones?: string | null
          tipo: Database["public"]["Enums"]["tipo_deposicion"]
          updated_at?: string
        }
        Update: {
          agenda_id?: string
          cantidad?: Database["public"]["Enums"]["cantidad_deposicion"]
          consistencia?:
            | Database["public"]["Enums"]["consistencia_deposicion"]
            | null
          created_at?: string
          hora?: string | null
          id?: string
          observaciones?: string | null
          tipo?: Database["public"]["Enums"]["tipo_deposicion"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "deposiciones_agenda_id_fkey"
            columns: ["agenda_id"]
            isOneToOne: false
            referencedRelation: "agendas_diarias"
            referencedColumns: ["id"]
          },
        ]
      }
      dias_centro: {
        Row: {
          centro_id: string
          creado_por: string | null
          created_at: string
          fecha: string
          id: string
          observaciones: string | null
          tipo: Database["public"]["Enums"]["tipo_dia_centro"]
          updated_at: string
        }
        Insert: {
          centro_id: string
          creado_por?: string | null
          created_at?: string
          fecha: string
          id?: string
          observaciones?: string | null
          tipo: Database["public"]["Enums"]["tipo_dia_centro"]
          updated_at?: string
        }
        Update: {
          centro_id?: string
          creado_por?: string | null
          created_at?: string
          fecha?: string
          id?: string
          observaciones?: string | null
          tipo?: Database["public"]["Enums"]["tipo_dia_centro"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "dias_centro_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "dias_centro_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      documentos_centro: {
        Row: {
          centro_id: string
          creado_por: string
          created_at: string
          de_curso: boolean
          id: string
          obligatorio: boolean
          orden: number
          retirado_at: string | null
          titulo: string
          updated_at: string
        }
        Insert: {
          centro_id: string
          creado_por: string
          created_at?: string
          de_curso: boolean
          id?: string
          obligatorio?: boolean
          orden?: number
          retirado_at?: string | null
          titulo: string
          updated_at?: string
        }
        Update: {
          centro_id?: string
          creado_por?: string
          created_at?: string
          de_curso?: boolean
          id?: string
          obligatorio?: boolean
          orden?: number
          retirado_at?: string | null
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "documentos_centro_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_centro_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      documentos_centro_versiones: {
        Row: {
          bytes: number
          centro_id: string
          curso_academico_id: string | null
          documento_id: string
          id: string
          numero: number
          pide_refirma: boolean
          ruta: string
          sha256: string
          subida_at: string
          subida_por: string
        }
        Insert: {
          bytes: number
          centro_id: string
          curso_academico_id?: string | null
          documento_id: string
          id?: string
          numero: number
          pide_refirma?: boolean
          ruta: string
          sha256: string
          subida_at?: string
          subida_por: string
        }
        Update: {
          bytes?: number
          centro_id?: string
          curso_academico_id?: string | null
          documento_id?: string
          id?: string
          numero?: number
          pide_refirma?: boolean
          ruta?: string
          sha256?: string
          subida_at?: string
          subida_por?: string
        }
        Relationships: [
          {
            foreignKeyName: "documentos_centro_versiones_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_centro_versiones_curso_academico_id_fkey"
            columns: ["curso_academico_id"]
            isOneToOne: false
            referencedRelation: "cursos_academicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_centro_versiones_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "documentos_centro"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documentos_centro_versiones_subida_por_fkey"
            columns: ["subida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      eventos: {
        Row: {
          ambito: Database["public"]["Enums"]["ambito_evento"]
          aula_id: string | null
          centro_id: string
          creado_por: string
          created_at: string
          descripcion: string | null
          estado: Database["public"]["Enums"]["evento_estado"]
          fecha: string
          fecha_fin: string | null
          hora_fin: string | null
          hora_inicio: string | null
          id: string
          lugar: string | null
          nino_id: string | null
          requiere_confirmacion: boolean
          tipo: Database["public"]["Enums"]["tipo_evento"]
          titulo: string
          updated_at: string
        }
        Insert: {
          ambito: Database["public"]["Enums"]["ambito_evento"]
          aula_id?: string | null
          centro_id: string
          creado_por: string
          created_at?: string
          descripcion?: string | null
          estado?: Database["public"]["Enums"]["evento_estado"]
          fecha: string
          fecha_fin?: string | null
          hora_fin?: string | null
          hora_inicio?: string | null
          id?: string
          lugar?: string | null
          nino_id?: string | null
          requiere_confirmacion?: boolean
          tipo: Database["public"]["Enums"]["tipo_evento"]
          titulo: string
          updated_at?: string
        }
        Update: {
          ambito?: Database["public"]["Enums"]["ambito_evento"]
          aula_id?: string | null
          centro_id?: string
          creado_por?: string
          created_at?: string
          descripcion?: string | null
          estado?: Database["public"]["Enums"]["evento_estado"]
          fecha?: string
          fecha_fin?: string | null
          hora_fin?: string | null
          hora_inicio?: string | null
          id?: string
          lugar?: string | null
          nino_id?: string | null
          requiere_confirmacion?: boolean
          tipo?: Database["public"]["Enums"]["tipo_evento"]
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "eventos_aula_id_fkey"
            columns: ["aula_id"]
            isOneToOne: false
            referencedRelation: "aulas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eventos_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eventos_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "eventos_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      export_log: {
        Row: {
          centro_id: string
          created_at: string
          id: string
          solicitado_por: string | null
          sujeto_id: string
          sujeto_tipo: string
        }
        Insert: {
          centro_id: string
          created_at?: string
          id?: string
          solicitado_por?: string | null
          sujeto_id: string
          sujeto_tipo: string
        }
        Update: {
          centro_id?: string
          created_at?: string
          id?: string
          solicitado_por?: string | null
          sujeto_id?: string
          sujeto_tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "export_log_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "export_log_solicitado_por_fkey"
            columns: ["solicitado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      familia_tutores: {
        Row: {
          centro_id: string | null
          created_at: string
          deleted_at: string | null
          direccion_calle: string | null
          direccion_ciudad: string | null
          direccion_cp: string | null
          direccion_numero: string | null
          dni_documento_path: string | null
          dni_numero: string | null
          email: string | null
          empresa: string | null
          estudios: string | null
          familia_id: string
          fecha_nacimiento: string | null
          id: string
          nombre_completo: string | null
          rol_familia: string
          telefono: string | null
          updated_at: string
          usuario_id: string | null
        }
        Insert: {
          centro_id?: string | null
          created_at?: string
          deleted_at?: string | null
          direccion_calle?: string | null
          direccion_ciudad?: string | null
          direccion_cp?: string | null
          direccion_numero?: string | null
          dni_documento_path?: string | null
          dni_numero?: string | null
          email?: string | null
          empresa?: string | null
          estudios?: string | null
          familia_id: string
          fecha_nacimiento?: string | null
          id?: string
          nombre_completo?: string | null
          rol_familia: string
          telefono?: string | null
          updated_at?: string
          usuario_id?: string | null
        }
        Update: {
          centro_id?: string | null
          created_at?: string
          deleted_at?: string | null
          direccion_calle?: string | null
          direccion_ciudad?: string | null
          direccion_cp?: string | null
          direccion_numero?: string | null
          dni_documento_path?: string | null
          dni_numero?: string | null
          email?: string | null
          empresa?: string | null
          estudios?: string | null
          familia_id?: string
          fecha_nacimiento?: string | null
          id?: string
          nombre_completo?: string | null
          rol_familia?: string
          telefono?: string | null
          updated_at?: string
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "familia_tutores_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "familia_tutores_familia_id_fkey"
            columns: ["familia_id"]
            isOneToOne: false
            referencedRelation: "familias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "familia_tutores_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      familias: {
        Row: {
          centro_id: string
          created_at: string
          deleted_at: string | null
          deleted_reason: Database["public"]["Enums"]["motivo_borrado"] | null
          etiqueta: string
          id: string
          metodo_pago: Database["public"]["Enums"]["metodo_pago"] | null
          metodo_pago_manual: boolean
          updated_at: string
        }
        Insert: {
          centro_id: string
          created_at?: string
          deleted_at?: string | null
          deleted_reason?: Database["public"]["Enums"]["motivo_borrado"] | null
          etiqueta: string
          id?: string
          metodo_pago?: Database["public"]["Enums"]["metodo_pago"] | null
          metodo_pago_manual?: boolean
          updated_at?: string
        }
        Update: {
          centro_id?: string
          created_at?: string
          deleted_at?: string | null
          deleted_reason?: Database["public"]["Enums"]["motivo_borrado"] | null
          etiqueta?: string
          id?: string
          metodo_pago?: Database["public"]["Enums"]["metodo_pago"] | null
          metodo_pago_manual?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "familias_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
        ]
      }
      firmas_autorizacion: {
        Row: {
          autorizacion_id: string
          comentario: string | null
          created_at: string
          datos: Json
          decision: Database["public"]["Enums"]["firma_decision"]
          firma_imagen: string | null
          firmado_at: string
          firmante_id: string
          id: string
          ip_address: unknown
          metodo_firma: Database["public"]["Enums"]["firma_metodo"]
          nino_id: string
          nombre_tecleado: string
          rol_firmante: Database["public"]["Enums"]["tipo_vinculo"]
          texto_hash: string
          texto_version: string
          user_agent: string | null
        }
        Insert: {
          autorizacion_id: string
          comentario?: string | null
          created_at?: string
          datos?: Json
          decision: Database["public"]["Enums"]["firma_decision"]
          firma_imagen?: string | null
          firmado_at?: string
          firmante_id: string
          id?: string
          ip_address?: unknown
          metodo_firma: Database["public"]["Enums"]["firma_metodo"]
          nino_id: string
          nombre_tecleado: string
          rol_firmante: Database["public"]["Enums"]["tipo_vinculo"]
          texto_hash: string
          texto_version: string
          user_agent?: string | null
        }
        Update: {
          autorizacion_id?: string
          comentario?: string | null
          created_at?: string
          datos?: Json
          decision?: Database["public"]["Enums"]["firma_decision"]
          firma_imagen?: string | null
          firmado_at?: string
          firmante_id?: string
          id?: string
          ip_address?: unknown
          metodo_firma?: Database["public"]["Enums"]["firma_metodo"]
          nino_id?: string
          nombre_tecleado?: string
          rol_firmante?: Database["public"]["Enums"]["tipo_vinculo"]
          texto_hash?: string
          texto_version?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "firmas_autorizacion_autorizacion_id_fkey"
            columns: ["autorizacion_id"]
            isOneToOne: false
            referencedRelation: "autorizaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firmas_autorizacion_firmante_id_fkey"
            columns: ["firmante_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firmas_autorizacion_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      firmas_documentos_centro: {
        Row: {
          centro_id: string
          curso_academico_id: string | null
          curso_nombre: string | null
          documento_id: string
          firma_imagen: string | null
          firmado_at: string
          firmante_id: string
          id: string
          ip_address: unknown
          metodo_firma: Database["public"]["Enums"]["firma_metodo"]
          nino_id: string
          nombre_tecleado: string
          numero: number
          rol_firmante: Database["public"]["Enums"]["tipo_vinculo"]
          sha256: string
          titulo: string
          user_agent: string | null
          version_id: string
        }
        Insert: {
          centro_id: string
          curso_academico_id?: string | null
          curso_nombre?: string | null
          documento_id: string
          firma_imagen?: string | null
          firmado_at?: string
          firmante_id: string
          id?: string
          ip_address?: unknown
          metodo_firma?: Database["public"]["Enums"]["firma_metodo"]
          nino_id: string
          nombre_tecleado: string
          numero: number
          rol_firmante: Database["public"]["Enums"]["tipo_vinculo"]
          sha256: string
          titulo: string
          user_agent?: string | null
          version_id: string
        }
        Update: {
          centro_id?: string
          curso_academico_id?: string | null
          curso_nombre?: string | null
          documento_id?: string
          firma_imagen?: string | null
          firmado_at?: string
          firmante_id?: string
          id?: string
          ip_address?: unknown
          metodo_firma?: Database["public"]["Enums"]["firma_metodo"]
          nino_id?: string
          nombre_tecleado?: string
          numero?: number
          rol_firmante?: Database["public"]["Enums"]["tipo_vinculo"]
          sha256?: string
          titulo?: string
          user_agent?: string | null
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "firmas_documentos_centro_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firmas_documentos_centro_curso_academico_id_fkey"
            columns: ["curso_academico_id"]
            isOneToOne: false
            referencedRelation: "cursos_academicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firmas_documentos_centro_documento_id_fkey"
            columns: ["documento_id"]
            isOneToOne: false
            referencedRelation: "documentos_centro"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firmas_documentos_centro_firmante_id_fkey"
            columns: ["firmante_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firmas_documentos_centro_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firmas_documentos_centro_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: false
            referencedRelation: "documentos_centro_versiones"
            referencedColumns: ["id"]
          },
        ]
      }
      firmas_ficha: {
        Row: {
          contenido_cifrado: string
          contenido_sha256: string
          ficha_version: number
          firma_imagen: string | null
          firmado_at: string
          firmante_id: string
          id: string
          ip_address: unknown
          metodo_firma: Database["public"]["Enums"]["firma_metodo"]
          nino_id: string
          nombre_tecleado: string
          plantilla_fondo_id: string | null
          plantilla_pdf_version: number
          rol_firmante: Database["public"]["Enums"]["tipo_vinculo"]
          tutor_id: string | null
          user_agent: string | null
        }
        Insert: {
          contenido_cifrado: string
          contenido_sha256: string
          ficha_version: number
          firma_imagen?: string | null
          firmado_at?: string
          firmante_id: string
          id?: string
          ip_address?: unknown
          metodo_firma: Database["public"]["Enums"]["firma_metodo"]
          nino_id: string
          nombre_tecleado: string
          plantilla_fondo_id?: string | null
          plantilla_pdf_version: number
          rol_firmante: Database["public"]["Enums"]["tipo_vinculo"]
          tutor_id?: string | null
          user_agent?: string | null
        }
        Update: {
          contenido_cifrado?: string
          contenido_sha256?: string
          ficha_version?: number
          firma_imagen?: string | null
          firmado_at?: string
          firmante_id?: string
          id?: string
          ip_address?: unknown
          metodo_firma?: Database["public"]["Enums"]["firma_metodo"]
          nino_id?: string
          nombre_tecleado?: string
          plantilla_fondo_id?: string | null
          plantilla_pdf_version?: number
          rol_firmante?: Database["public"]["Enums"]["tipo_vinculo"]
          tutor_id?: string | null
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "firmas_ficha_firmante_id_fkey"
            columns: ["firmante_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firmas_ficha_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firmas_ficha_plantilla_fondo_id_fkey"
            columns: ["plantilla_fondo_id"]
            isOneToOne: false
            referencedRelation: "plantillas_fondo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "firmas_ficha_tutor_id_fkey"
            columns: ["tutor_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      gastos_gestion: {
        Row: {
          centro_id: string
          cobrado_at: string | null
          cobrado_por: string | null
          created_at: string
          curso_academico_id: string
          forma: string | null
          id: string
          importe_centimos: number | null
          justificante_path: string | null
          nino_id: string
          updated_at: string
        }
        Insert: {
          centro_id: string
          cobrado_at?: string | null
          cobrado_por?: string | null
          created_at?: string
          curso_academico_id: string
          forma?: string | null
          id?: string
          importe_centimos?: number | null
          justificante_path?: string | null
          nino_id: string
          updated_at?: string
        }
        Update: {
          centro_id?: string
          cobrado_at?: string | null
          cobrado_por?: string | null
          created_at?: string
          curso_academico_id?: string
          forma?: string | null
          id?: string
          importe_centimos?: number | null
          justificante_path?: string | null
          nino_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gastos_gestion_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_gestion_cobrado_por_fkey"
            columns: ["cobrado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_gestion_curso_academico_id_fkey"
            columns: ["curso_academico_id"]
            isOneToOne: false
            referencedRelation: "cursos_academicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_gestion_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      gastos_gestion_curso: {
        Row: {
          centro_id: string
          created_at: string
          curso_academico_id: string
          id: string
          importe_centimos: number
          updated_at: string
        }
        Insert: {
          centro_id: string
          created_at?: string
          curso_academico_id: string
          id?: string
          importe_centimos: number
          updated_at?: string
        }
        Update: {
          centro_id?: string
          created_at?: string
          curso_academico_id?: string
          id?: string
          importe_centimos?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "gastos_gestion_curso_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "gastos_gestion_curso_curso_academico_id_fkey"
            columns: ["curso_academico_id"]
            isOneToOne: true
            referencedRelation: "cursos_academicos"
            referencedColumns: ["id"]
          },
        ]
      }
      info_medica_emergencia: {
        Row: {
          alergias_graves: string | null
          alergias_leves: string | null
          created_at: string
          id: string
          medicacion_habitual: string | null
          medico_familia: string | null
          nino_id: string
          notas_emergencia: string | null
          telefono_emergencia: string | null
          updated_at: string
        }
        Insert: {
          alergias_graves?: string | null
          alergias_leves?: string | null
          created_at?: string
          id?: string
          medicacion_habitual?: string | null
          medico_familia?: string | null
          nino_id: string
          notas_emergencia?: string | null
          telefono_emergencia?: string | null
          updated_at?: string
        }
        Update: {
          alergias_graves?: string | null
          alergias_leves?: string | null
          created_at?: string
          id?: string
          medicacion_habitual?: string | null
          medico_familia?: string | null
          nino_id?: string
          notas_emergencia?: string | null
          telefono_emergencia?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "info_medica_emergencia_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: true
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      informes_evolucion: {
        Row: {
          centro_id: string
          creado_por: string
          created_at: string
          curso_academico_id: string
          estado: Database["public"]["Enums"]["estado_informe"]
          estructura_snapshot: Json
          id: string
          nino_id: string
          notificado_at: string | null
          observaciones_generales: string | null
          periodo: Database["public"]["Enums"]["periodo_informe"]
          plantilla_id: string
          publicado_at: string | null
          respuestas: Json
          updated_at: string
        }
        Insert: {
          centro_id: string
          creado_por: string
          created_at?: string
          curso_academico_id: string
          estado?: Database["public"]["Enums"]["estado_informe"]
          estructura_snapshot: Json
          id?: string
          nino_id: string
          notificado_at?: string | null
          observaciones_generales?: string | null
          periodo: Database["public"]["Enums"]["periodo_informe"]
          plantilla_id: string
          publicado_at?: string | null
          respuestas?: Json
          updated_at?: string
        }
        Update: {
          centro_id?: string
          creado_por?: string
          created_at?: string
          curso_academico_id?: string
          estado?: Database["public"]["Enums"]["estado_informe"]
          estructura_snapshot?: Json
          id?: string
          nino_id?: string
          notificado_at?: string | null
          observaciones_generales?: string | null
          periodo?: Database["public"]["Enums"]["periodo_informe"]
          plantilla_id?: string
          publicado_at?: string | null
          respuestas?: Json
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "informes_evolucion_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "informes_evolucion_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "informes_evolucion_curso_academico_id_fkey"
            columns: ["curso_academico_id"]
            isOneToOne: false
            referencedRelation: "cursos_academicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "informes_evolucion_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "informes_evolucion_plantilla_id_fkey"
            columns: ["plantilla_id"]
            isOneToOne: false
            referencedRelation: "plantillas_informe"
            referencedColumns: ["id"]
          },
        ]
      }
      invitaciones: {
        Row: {
          accepted_at: string | null
          aula_id: string | null
          centro_id: string
          created_at: string
          email: string
          expires_at: string
          id: string
          invitado_por: string | null
          nino_id: string | null
          nombre_completo: string | null
          rejected_at: string | null
          rol_objetivo: Database["public"]["Enums"]["user_role"]
          tipo_personal_aula:
            | Database["public"]["Enums"]["tipo_personal_aula"]
            | null
          tipo_vinculo: Database["public"]["Enums"]["tipo_vinculo"] | null
          token: string
        }
        Insert: {
          accepted_at?: string | null
          aula_id?: string | null
          centro_id: string
          created_at?: string
          email: string
          expires_at: string
          id?: string
          invitado_por?: string | null
          nino_id?: string | null
          nombre_completo?: string | null
          rejected_at?: string | null
          rol_objetivo: Database["public"]["Enums"]["user_role"]
          tipo_personal_aula?:
            | Database["public"]["Enums"]["tipo_personal_aula"]
            | null
          tipo_vinculo?: Database["public"]["Enums"]["tipo_vinculo"] | null
          token?: string
        }
        Update: {
          accepted_at?: string | null
          aula_id?: string | null
          centro_id?: string
          created_at?: string
          email?: string
          expires_at?: string
          id?: string
          invitado_por?: string | null
          nino_id?: string | null
          nombre_completo?: string | null
          rejected_at?: string | null
          rol_objetivo?: Database["public"]["Enums"]["user_role"]
          tipo_personal_aula?:
            | Database["public"]["Enums"]["tipo_personal_aula"]
            | null
          tipo_vinculo?: Database["public"]["Enums"]["tipo_vinculo"] | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "invitaciones_aula_id_fkey"
            columns: ["aula_id"]
            isOneToOne: false
            referencedRelation: "aulas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitaciones_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitaciones_invitado_por_fkey"
            columns: ["invitado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invitaciones_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      lectura_anuncio: {
        Row: {
          anuncio_id: string
          id: string
          leido_at: string
          usuario_id: string
        }
        Insert: {
          anuncio_id: string
          id?: string
          leido_at: string
          usuario_id: string
        }
        Update: {
          anuncio_id?: string
          id?: string
          leido_at?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lectura_anuncio_anuncio_id_fkey"
            columns: ["anuncio_id"]
            isOneToOne: false
            referencedRelation: "anuncios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lectura_anuncio_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      lectura_conversacion: {
        Row: {
          conversacion_id: string
          id: string
          last_read_at: string
          usuario_id: string
        }
        Insert: {
          conversacion_id: string
          id?: string
          last_read_at: string
          usuario_id: string
        }
        Update: {
          conversacion_id?: string
          id?: string
          last_read_at?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "lectura_conversacion_conversacion_id_fkey"
            columns: ["conversacion_id"]
            isOneToOne: false
            referencedRelation: "conversaciones"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lectura_conversacion_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      lecturas_ficha_medica: {
        Row: {
          campos: string[]
          centro_id: string
          id: string
          lector_id: string | null
          leida_en: string
          nino_id: string
          origen: string
          rol_lector: string
        }
        Insert: {
          campos?: string[]
          centro_id: string
          id?: string
          lector_id?: string | null
          leida_en?: string
          nino_id: string
          origen: string
          rol_lector: string
        }
        Update: {
          campos?: string[]
          centro_id?: string
          id?: string
          lector_id?: string | null
          leida_en?: string
          nino_id?: string
          origen?: string
          rol_lector?: string
        }
        Relationships: [
          {
            foreignKeyName: "lecturas_ficha_medica_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lecturas_ficha_medica_lector_id_fkey"
            columns: ["lector_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lecturas_ficha_medica_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      lecturas_mandato_sepa: {
        Row: {
          centro_id: string
          id: string
          lector_id: string | null
          leida_en: string
          mandato_id: string
          origen: string
          rol_lector: string
        }
        Insert: {
          centro_id: string
          id?: string
          lector_id?: string | null
          leida_en?: string
          mandato_id: string
          origen: string
          rol_lector: string
        }
        Update: {
          centro_id?: string
          id?: string
          lector_id?: string | null
          leida_en?: string
          mandato_id?: string
          origen?: string
          rol_lector?: string
        }
        Relationships: [
          {
            foreignKeyName: "lecturas_mandato_sepa_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lecturas_mandato_sepa_lector_id_fkey"
            columns: ["lector_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lecturas_mandato_sepa_mandato_id_fkey"
            columns: ["mandato_id"]
            isOneToOne: false
            referencedRelation: "mandatos_sepa"
            referencedColumns: ["id"]
          },
        ]
      }
      lineas_recibo: {
        Row: {
          arrastre_de_recibo_id: string | null
          beca_tramo_id: string | null
          cantidad: number
          centro_id: string
          concepto_id: string | null
          created_at: string
          descripcion: string
          id: string
          importe_centimos: number
          nino_id: string | null
          nino_nombre: string | null
          origen: string
          precio_unitario_centimos: number
          recibo_id: string
          sobrante_de_desborde_id: string | null
        }
        Insert: {
          arrastre_de_recibo_id?: string | null
          beca_tramo_id?: string | null
          cantidad: number
          centro_id: string
          concepto_id?: string | null
          created_at?: string
          descripcion: string
          id?: string
          importe_centimos: number
          nino_id?: string | null
          nino_nombre?: string | null
          origen: string
          precio_unitario_centimos: number
          recibo_id: string
          sobrante_de_desborde_id?: string | null
        }
        Update: {
          arrastre_de_recibo_id?: string | null
          beca_tramo_id?: string | null
          cantidad?: number
          centro_id?: string
          concepto_id?: string | null
          created_at?: string
          descripcion?: string
          id?: string
          importe_centimos?: number
          nino_id?: string | null
          nino_nombre?: string | null
          origen?: string
          precio_unitario_centimos?: number
          recibo_id?: string
          sobrante_de_desborde_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "lineas_recibo_arrastre_de_recibo_id_fkey"
            columns: ["arrastre_de_recibo_id"]
            isOneToOne: false
            referencedRelation: "recibos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineas_recibo_beca_tramo_id_fkey"
            columns: ["beca_tramo_id"]
            isOneToOne: false
            referencedRelation: "beca_comedor_tramo"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineas_recibo_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineas_recibo_concepto_id_fkey"
            columns: ["concepto_id"]
            isOneToOne: false
            referencedRelation: "conceptos_cobro"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineas_recibo_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineas_recibo_recibo_id_fkey"
            columns: ["recibo_id"]
            isOneToOne: false
            referencedRelation: "recibos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lineas_recibo_sobrante_de_desborde_id_fkey"
            columns: ["sobrante_de_desborde_id"]
            isOneToOne: false
            referencedRelation: "beca_comedor_desborde"
            referencedColumns: ["id"]
          },
        ]
      }
      lista_espera: {
        Row: {
          apellidos_nino: string | null
          centro_id: string
          created_at: string
          curso_academico_id: string
          descartado_at: string | null
          email_tutor: string | null
          estado: Database["public"]["Enums"]["estado_lista_espera"]
          fecha_nacimiento: string | null
          id: string
          nino_id: string | null
          nombre_nino: string
          nota: string | null
          posicion: number
          primer_apellido_nino: string | null
          segundo_apellido_nino: string | null
          telefono_tutor: string | null
          tutor_usuario_id: string | null
          updated_at: string
        }
        Insert: {
          apellidos_nino?: string | null
          centro_id: string
          created_at?: string
          curso_academico_id: string
          descartado_at?: string | null
          email_tutor?: string | null
          estado?: Database["public"]["Enums"]["estado_lista_espera"]
          fecha_nacimiento?: string | null
          id?: string
          nino_id?: string | null
          nombre_nino: string
          nota?: string | null
          posicion: number
          primer_apellido_nino?: string | null
          segundo_apellido_nino?: string | null
          telefono_tutor?: string | null
          tutor_usuario_id?: string | null
          updated_at?: string
        }
        Update: {
          apellidos_nino?: string | null
          centro_id?: string
          created_at?: string
          curso_academico_id?: string
          descartado_at?: string | null
          email_tutor?: string | null
          estado?: Database["public"]["Enums"]["estado_lista_espera"]
          fecha_nacimiento?: string | null
          id?: string
          nino_id?: string | null
          nombre_nino?: string
          nota?: string | null
          posicion?: number
          primer_apellido_nino?: string | null
          segundo_apellido_nino?: string | null
          telefono_tutor?: string | null
          tutor_usuario_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "lista_espera_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lista_espera_curso_academico_id_fkey"
            columns: ["curso_academico_id"]
            isOneToOne: false
            referencedRelation: "cursos_academicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lista_espera_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lista_espera_tutor_usuario_id_fkey"
            columns: ["tutor_usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      mandatos_sepa: {
        Row: {
          acreedor_cid: string | null
          acreedor_direccion: string | null
          acreedor_nombre: string | null
          centro_id: string
          created_at: string
          deleted_at: string | null
          documento_idioma: string | null
          documento_path: string | null
          documento_sha256: string | null
          estado: Database["public"]["Enums"]["estado_mandato_sepa"]
          familia_id: string | null
          fecha_firma: string | null
          firma_imagen: string | null
          iban_cifrado: string
          iban_ultimos4: string | null
          id: string
          identificador_mandato: string
          ip_address: unknown
          metodo_firma: Database["public"]["Enums"]["firma_metodo"]
          nino_id: string | null
          nombre_tecleado: string | null
          plantilla_pdf_version: number | null
          texto_hash: string | null
          titular: string
          titular_direccion: string | null
          titular_documento: string | null
          updated_at: string
          user_agent: string | null
          usuario_id: string
          version_canonico: number
        }
        Insert: {
          acreedor_cid?: string | null
          acreedor_direccion?: string | null
          acreedor_nombre?: string | null
          centro_id: string
          created_at?: string
          deleted_at?: string | null
          documento_idioma?: string | null
          documento_path?: string | null
          documento_sha256?: string | null
          estado?: Database["public"]["Enums"]["estado_mandato_sepa"]
          familia_id?: string | null
          fecha_firma?: string | null
          firma_imagen?: string | null
          iban_cifrado: string
          iban_ultimos4?: string | null
          id?: string
          identificador_mandato: string
          ip_address?: unknown
          metodo_firma?: Database["public"]["Enums"]["firma_metodo"]
          nino_id?: string | null
          nombre_tecleado?: string | null
          plantilla_pdf_version?: number | null
          texto_hash?: string | null
          titular: string
          titular_direccion?: string | null
          titular_documento?: string | null
          updated_at?: string
          user_agent?: string | null
          usuario_id: string
          version_canonico?: number
        }
        Update: {
          acreedor_cid?: string | null
          acreedor_direccion?: string | null
          acreedor_nombre?: string | null
          centro_id?: string
          created_at?: string
          deleted_at?: string | null
          documento_idioma?: string | null
          documento_path?: string | null
          documento_sha256?: string | null
          estado?: Database["public"]["Enums"]["estado_mandato_sepa"]
          familia_id?: string | null
          fecha_firma?: string | null
          firma_imagen?: string | null
          iban_cifrado?: string
          iban_ultimos4?: string | null
          id?: string
          identificador_mandato?: string
          ip_address?: unknown
          metodo_firma?: Database["public"]["Enums"]["firma_metodo"]
          nino_id?: string | null
          nombre_tecleado?: string | null
          plantilla_pdf_version?: number | null
          texto_hash?: string | null
          titular?: string
          titular_direccion?: string | null
          titular_documento?: string | null
          updated_at?: string
          user_agent?: string | null
          usuario_id?: string
          version_canonico?: number
        }
        Relationships: [
          {
            foreignKeyName: "mandatos_sepa_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mandatos_sepa_familia_id_fkey"
            columns: ["familia_id"]
            isOneToOne: false
            referencedRelation: "familias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mandatos_sepa_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mandatos_sepa_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      matriculas: {
        Row: {
          activada_at: string | null
          aula_id: string
          created_at: string
          curso_academico_id: string
          deleted_at: string | null
          estado: Database["public"]["Enums"]["matricula_estado"]
          fecha_alta: string
          fecha_baja: string | null
          id: string
          motivo_baja: string | null
          nino_id: string
        }
        Insert: {
          activada_at?: string | null
          aula_id: string
          created_at?: string
          curso_academico_id: string
          deleted_at?: string | null
          estado: Database["public"]["Enums"]["matricula_estado"]
          fecha_alta?: string
          fecha_baja?: string | null
          id?: string
          motivo_baja?: string | null
          nino_id: string
        }
        Update: {
          activada_at?: string | null
          aula_id?: string
          created_at?: string
          curso_academico_id?: string
          deleted_at?: string | null
          estado?: Database["public"]["Enums"]["matricula_estado"]
          fecha_alta?: string
          fecha_baja?: string | null
          id?: string
          motivo_baja?: string | null
          nino_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "matriculas_aula_curso_fkey"
            columns: ["aula_id", "curso_academico_id"]
            isOneToOne: false
            referencedRelation: "aulas_curso"
            referencedColumns: ["aula_id", "curso_academico_id"]
          },
          {
            foreignKeyName: "matriculas_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      media: {
        Row: {
          alto: number | null
          ancho: number | null
          bucket: string
          bytes: number | null
          centro_id: string
          created_at: string
          hash: string | null
          id: string
          mime: string
          path: string
          path_miniatura: string | null
          publicacion_id: string
        }
        Insert: {
          alto?: number | null
          ancho?: number | null
          bucket: string
          bytes?: number | null
          centro_id: string
          created_at?: string
          hash?: string | null
          id?: string
          mime: string
          path: string
          path_miniatura?: string | null
          publicacion_id: string
        }
        Update: {
          alto?: number | null
          ancho?: number | null
          bucket?: string
          bytes?: number | null
          centro_id?: string
          created_at?: string
          hash?: string | null
          id?: string
          mime?: string
          path?: string
          path_miniatura?: string | null
          publicacion_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "media_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "media_publicacion_id_fkey"
            columns: ["publicacion_id"]
            isOneToOne: false
            referencedRelation: "publicaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      media_etiquetas: {
        Row: {
          centro_id: string
          created_at: string
          id: string
          media_id: string
          nino_id: string
          resuelta_en: string | null
          resuelta_por: string | null
        }
        Insert: {
          centro_id: string
          created_at?: string
          id?: string
          media_id: string
          nino_id: string
          resuelta_en?: string | null
          resuelta_por?: string | null
        }
        Update: {
          centro_id?: string
          created_at?: string
          id?: string
          media_id?: string
          nino_id?: string
          resuelta_en?: string | null
          resuelta_por?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "media_etiquetas_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "media_etiquetas_media_id_fkey"
            columns: ["media_id"]
            isOneToOne: false
            referencedRelation: "media"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "media_etiquetas_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "media_etiquetas_resuelta_por_fkey"
            columns: ["resuelta_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      mensajes: {
        Row: {
          autor_id: string
          contenido: string
          conversacion_id: string
          created_at: string
          erroneo: boolean
          id: string
          updated_at: string
        }
        Insert: {
          autor_id: string
          contenido: string
          conversacion_id: string
          created_at?: string
          erroneo?: boolean
          id?: string
          updated_at?: string
        }
        Update: {
          autor_id?: string
          contenido?: string
          conversacion_id?: string
          created_at?: string
          erroneo?: boolean
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mensajes_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mensajes_conversacion_id_fkey"
            columns: ["conversacion_id"]
            isOneToOne: false
            referencedRelation: "conversaciones"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_dia: {
        Row: {
          comida_postre: string | null
          comida_primero: string | null
          comida_segundo: string | null
          created_at: string
          desayuno: string | null
          fecha: string
          id: string
          media_manana: string | null
          merienda: string | null
          plantilla_id: string
          updated_at: string
        }
        Insert: {
          comida_postre?: string | null
          comida_primero?: string | null
          comida_segundo?: string | null
          created_at?: string
          desayuno?: string | null
          fecha: string
          id?: string
          media_manana?: string | null
          merienda?: string | null
          plantilla_id: string
          updated_at?: string
        }
        Update: {
          comida_postre?: string | null
          comida_primero?: string | null
          comida_segundo?: string | null
          created_at?: string
          desayuno?: string | null
          fecha?: string
          id?: string
          media_manana?: string | null
          merienda?: string | null
          plantilla_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "menu_dia_plantilla_id_fkey"
            columns: ["plantilla_id"]
            isOneToOne: false
            referencedRelation: "plantillas_menu_mensual"
            referencedColumns: ["id"]
          },
        ]
      }
      metodo_pago_familia: {
        Row: {
          anio: number
          centro_id: string
          created_at: string
          deleted_at: string | null
          familia_id: string
          id: string
          mes: number
          metodo: Database["public"]["Enums"]["metodo_pago"]
          updated_at: string
        }
        Insert: {
          anio: number
          centro_id: string
          created_at?: string
          deleted_at?: string | null
          familia_id: string
          id?: string
          mes: number
          metodo: Database["public"]["Enums"]["metodo_pago"]
          updated_at?: string
        }
        Update: {
          anio?: number
          centro_id?: string
          created_at?: string
          deleted_at?: string | null
          familia_id?: string
          id?: string
          mes?: number
          metodo?: Database["public"]["Enums"]["metodo_pago"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "metodo_pago_familia_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metodo_pago_familia_familia_id_fkey"
            columns: ["familia_id"]
            isOneToOne: false
            referencedRelation: "familias"
            referencedColumns: ["id"]
          },
        ]
      }
      ninos: {
        Row: {
          apellidos: string | null
          centro_id: string
          como_nos_conocio: string | null
          como_nos_conocio_otro: string | null
          created_at: string
          deleted_at: string | null
          deleted_reason: Database["public"]["Enums"]["motivo_borrado"] | null
          direccion_calle: string | null
          direccion_ciudad: string | null
          direccion_cp: string | null
          direccion_numero: string | null
          direccion_provincia: string | null
          dni: string | null
          estado_civil_familia:
            | Database["public"]["Enums"]["estado_civil"]
            | null
          familia_id: string
          fecha_incorporacion: string | null
          fecha_nacimiento: string | null
          foto_url: string | null
          hermanos_lugar: number | null
          hermanos_total: number | null
          id: string
          idioma_principal: string | null
          libro_familia_path: string | null
          lugar_nacimiento: string | null
          nacionalidad: string | null
          nombre: string
          notas_admin: string | null
          observaciones_familia: string | null
          primer_apellido: string | null
          puede_aparecer_en_fotos: boolean
          purgado_en: string | null
          requiere_ambos_firmantes: boolean
          segundo_apellido: string | null
          sexo: Database["public"]["Enums"]["nino_sexo"] | null
          sip: string | null
          sip_documento_path: string | null
          updated_at: string
        }
        Insert: {
          apellidos?: string | null
          centro_id: string
          como_nos_conocio?: string | null
          como_nos_conocio_otro?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_reason?: Database["public"]["Enums"]["motivo_borrado"] | null
          direccion_calle?: string | null
          direccion_ciudad?: string | null
          direccion_cp?: string | null
          direccion_numero?: string | null
          direccion_provincia?: string | null
          dni?: string | null
          estado_civil_familia?:
            | Database["public"]["Enums"]["estado_civil"]
            | null
          familia_id: string
          fecha_incorporacion?: string | null
          fecha_nacimiento?: string | null
          foto_url?: string | null
          hermanos_lugar?: number | null
          hermanos_total?: number | null
          id?: string
          idioma_principal?: string | null
          libro_familia_path?: string | null
          lugar_nacimiento?: string | null
          nacionalidad?: string | null
          nombre: string
          notas_admin?: string | null
          observaciones_familia?: string | null
          primer_apellido?: string | null
          puede_aparecer_en_fotos?: boolean
          purgado_en?: string | null
          requiere_ambos_firmantes: boolean
          segundo_apellido?: string | null
          sexo?: Database["public"]["Enums"]["nino_sexo"] | null
          sip?: string | null
          sip_documento_path?: string | null
          updated_at?: string
        }
        Update: {
          apellidos?: string | null
          centro_id?: string
          como_nos_conocio?: string | null
          como_nos_conocio_otro?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_reason?: Database["public"]["Enums"]["motivo_borrado"] | null
          direccion_calle?: string | null
          direccion_ciudad?: string | null
          direccion_cp?: string | null
          direccion_numero?: string | null
          direccion_provincia?: string | null
          dni?: string | null
          estado_civil_familia?:
            | Database["public"]["Enums"]["estado_civil"]
            | null
          familia_id?: string
          fecha_incorporacion?: string | null
          fecha_nacimiento?: string | null
          foto_url?: string | null
          hermanos_lugar?: number | null
          hermanos_total?: number | null
          id?: string
          idioma_principal?: string | null
          libro_familia_path?: string | null
          lugar_nacimiento?: string | null
          nacionalidad?: string | null
          nombre?: string
          notas_admin?: string | null
          observaciones_familia?: string | null
          primer_apellido?: string | null
          puede_aparecer_en_fotos?: boolean
          purgado_en?: string | null
          requiere_ambos_firmantes?: boolean
          segundo_apellido?: string | null
          sexo?: Database["public"]["Enums"]["nino_sexo"] | null
          sip?: string | null
          sip_documento_path?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "ninos_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ninos_familia_id_fkey"
            columns: ["familia_id"]
            isOneToOne: false
            referencedRelation: "familias"
            referencedColumns: ["id"]
          },
        ]
      }
      olvido_solicitudes: {
        Row: {
          centro_id: string
          confirmada_en: string | null
          confirmada_por: string | null
          created_at: string
          estado: Database["public"]["Enums"]["olvido_estado"]
          estado_previo: Json | null
          gracia_hasta: string | null
          id: string
          inmediato: boolean
          motivo_rechazo: string | null
          nota_centro: string | null
          pedida_por_centro: boolean
          por_plazo: boolean
          purgado_en: string | null
          rechazada_en: string | null
          rechazada_por: string | null
          retirada_en: string | null
          retirada_por: string | null
          solicitado_en: string
          solicitado_por: string | null
          sujeto_id: string
          sujeto_tipo: Database["public"]["Enums"]["olvido_sujeto_tipo"]
          tutores_legales: string[] | null
        }
        Insert: {
          centro_id: string
          confirmada_en?: string | null
          confirmada_por?: string | null
          created_at?: string
          estado?: Database["public"]["Enums"]["olvido_estado"]
          estado_previo?: Json | null
          gracia_hasta?: string | null
          id?: string
          inmediato?: boolean
          motivo_rechazo?: string | null
          nota_centro?: string | null
          pedida_por_centro?: boolean
          por_plazo?: boolean
          purgado_en?: string | null
          rechazada_en?: string | null
          rechazada_por?: string | null
          retirada_en?: string | null
          retirada_por?: string | null
          solicitado_en?: string
          solicitado_por?: string | null
          sujeto_id: string
          sujeto_tipo: Database["public"]["Enums"]["olvido_sujeto_tipo"]
          tutores_legales?: string[] | null
        }
        Update: {
          centro_id?: string
          confirmada_en?: string | null
          confirmada_por?: string | null
          created_at?: string
          estado?: Database["public"]["Enums"]["olvido_estado"]
          estado_previo?: Json | null
          gracia_hasta?: string | null
          id?: string
          inmediato?: boolean
          motivo_rechazo?: string | null
          nota_centro?: string | null
          pedida_por_centro?: boolean
          por_plazo?: boolean
          purgado_en?: string | null
          rechazada_en?: string | null
          rechazada_por?: string | null
          retirada_en?: string | null
          retirada_por?: string | null
          solicitado_en?: string
          solicitado_por?: string | null
          sujeto_id?: string
          sujeto_tipo?: Database["public"]["Enums"]["olvido_sujeto_tipo"]
          tutores_legales?: string[] | null
        }
        Relationships: [
          {
            foreignKeyName: "olvido_solicitudes_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "olvido_solicitudes_confirmada_por_fkey"
            columns: ["confirmada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "olvido_solicitudes_rechazada_por_fkey"
            columns: ["rechazada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "olvido_solicitudes_retirada_por_fkey"
            columns: ["retirada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "olvido_solicitudes_solicitado_por_fkey"
            columns: ["solicitado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      parte_servicio_diario: {
        Row: {
          centro_id: string
          created_at: string
          fecha: string
          id: string
          nino_id: string
          presente: boolean
          servicio: Database["public"]["Enums"]["servicio_diario"]
          updated_at: string
        }
        Insert: {
          centro_id: string
          created_at?: string
          fecha: string
          id?: string
          nino_id: string
          presente: boolean
          servicio: Database["public"]["Enums"]["servicio_diario"]
          updated_at?: string
        }
        Update: {
          centro_id?: string
          created_at?: string
          fecha?: string
          id?: string
          nino_id?: string
          presente?: boolean
          servicio?: Database["public"]["Enums"]["servicio_diario"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "parte_servicio_diario_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "parte_servicio_diario_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      peticion_servicio: {
        Row: {
          centro_id: string
          concepto_id: string | null
          created_at: string
          id: string
          nino_id: string
          respuesta: string
          servicio: Database["public"]["Enums"]["servicio_diario"]
          updated_at: string
        }
        Insert: {
          centro_id: string
          concepto_id?: string | null
          created_at?: string
          id?: string
          nino_id: string
          respuesta: string
          servicio: Database["public"]["Enums"]["servicio_diario"]
          updated_at?: string
        }
        Update: {
          centro_id?: string
          concepto_id?: string | null
          created_at?: string
          id?: string
          nino_id?: string
          respuesta?: string
          servicio?: Database["public"]["Enums"]["servicio_diario"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "peticion_servicio_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "peticion_servicio_concepto_id_fkey"
            columns: ["concepto_id"]
            isOneToOne: false
            referencedRelation: "conceptos_cobro"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "peticion_servicio_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      plantillas_fondo: {
        Row: {
          bytes: number
          centro_id: string
          id: string
          paginas: number
          plantilla_version: number
          ruta: string
          sha256: string
          subida_at: string
          subida_por: string
          tipo: string
        }
        Insert: {
          bytes: number
          centro_id: string
          id?: string
          paginas: number
          plantilla_version: number
          ruta: string
          sha256: string
          subida_at?: string
          subida_por: string
          tipo: string
        }
        Update: {
          bytes?: number
          centro_id?: string
          id?: string
          paginas?: number
          plantilla_version?: number
          ruta?: string
          sha256?: string
          subida_at?: string
          subida_por?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "plantillas_fondo_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plantillas_fondo_subida_por_fkey"
            columns: ["subida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      plantillas_informe: {
        Row: {
          archivada_at: string | null
          archivada_por: string | null
          centro_id: string
          creado_por: string
          created_at: string
          estado: Database["public"]["Enums"]["estado_plantilla_informe"]
          estructura: Json
          id: string
          titulo: string
          updated_at: string
        }
        Insert: {
          archivada_at?: string | null
          archivada_por?: string | null
          centro_id: string
          creado_por: string
          created_at?: string
          estado?: Database["public"]["Enums"]["estado_plantilla_informe"]
          estructura?: Json
          id?: string
          titulo: string
          updated_at?: string
        }
        Update: {
          archivada_at?: string | null
          archivada_por?: string | null
          centro_id?: string
          creado_por?: string
          created_at?: string
          estado?: Database["public"]["Enums"]["estado_plantilla_informe"]
          estructura?: Json
          id?: string
          titulo?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "plantillas_informe_archivada_por_fkey"
            columns: ["archivada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plantillas_informe_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plantillas_informe_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      plantillas_menu_mensual: {
        Row: {
          anio: number
          centro_id: string
          creada_por: string | null
          created_at: string
          deleted_at: string | null
          estado: Database["public"]["Enums"]["estado_plantilla_menu"]
          id: string
          mes: number
          updated_at: string
        }
        Insert: {
          anio: number
          centro_id: string
          creada_por?: string | null
          created_at?: string
          deleted_at?: string | null
          estado?: Database["public"]["Enums"]["estado_plantilla_menu"]
          id?: string
          mes: number
          updated_at?: string
        }
        Update: {
          anio?: number
          centro_id?: string
          creada_por?: string | null
          created_at?: string
          deleted_at?: string | null
          estado?: Database["public"]["Enums"]["estado_plantilla_menu"]
          id?: string
          mes?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "plantillas_menu_mensual_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "plantillas_menu_mensual_creada_por_fkey"
            columns: ["creada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_admins: {
        Row: {
          created_at: string
          usuario_id: string
        }
        Insert: {
          created_at?: string
          usuario_id: string
        }
        Update: {
          created_at?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "platform_admins_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: true
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      preferencias_usuario: {
        Row: {
          clave: string
          updated_at: string
          usuario_id: string
          valor: string
        }
        Insert: {
          clave: string
          updated_at?: string
          usuario_id: string
          valor: string
        }
        Update: {
          clave?: string
          updated_at?: string
          usuario_id?: string
          valor?: string
        }
        Relationships: [
          {
            foreignKeyName: "preferencias_usuario_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      profes_aulas: {
        Row: {
          aula_id: string
          created_at: string
          curso_academico_id: string
          deleted_at: string | null
          fecha_fin: string | null
          fecha_inicio: string
          id: string
          profe_id: string
          tipo_personal_aula: Database["public"]["Enums"]["tipo_personal_aula"]
        }
        Insert: {
          aula_id: string
          created_at?: string
          curso_academico_id: string
          deleted_at?: string | null
          fecha_fin?: string | null
          fecha_inicio: string
          id?: string
          profe_id: string
          tipo_personal_aula: Database["public"]["Enums"]["tipo_personal_aula"]
        }
        Update: {
          aula_id?: string
          created_at?: string
          curso_academico_id?: string
          deleted_at?: string | null
          fecha_fin?: string | null
          fecha_inicio?: string
          id?: string
          profe_id?: string
          tipo_personal_aula?: Database["public"]["Enums"]["tipo_personal_aula"]
        }
        Relationships: [
          {
            foreignKeyName: "profes_aulas_aula_id_fkey"
            columns: ["aula_id"]
            isOneToOne: false
            referencedRelation: "aulas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profes_aulas_curso_academico_id_fkey"
            columns: ["curso_academico_id"]
            isOneToOne: false
            referencedRelation: "cursos_academicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "profes_aulas_profe_id_fkey"
            columns: ["profe_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      publicaciones: {
        Row: {
          aula_id: string
          autor_id: string
          centro_id: string
          created_at: string
          id: string
          texto: string | null
          updated_at: string
        }
        Insert: {
          aula_id: string
          autor_id: string
          centro_id: string
          created_at?: string
          id?: string
          texto?: string | null
          updated_at?: string
        }
        Update: {
          aula_id?: string
          autor_id?: string
          centro_id?: string
          created_at?: string
          id?: string
          texto?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "publicaciones_aula_id_fkey"
            columns: ["aula_id"]
            isOneToOne: false
            referencedRelation: "aulas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "publicaciones_autor_id_fkey"
            columns: ["autor_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "publicaciones_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          endpoint: string
          id: string
          last_active_at: string
          p256dh: string
          updated_at: string
          user_agent: string | null
          usuario_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          endpoint: string
          id?: string
          last_active_at?: string
          p256dh: string
          updated_at?: string
          user_agent?: string | null
          usuario_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          endpoint?: string
          id?: string
          last_active_at?: string
          p256dh?: string
          updated_at?: string
          user_agent?: string | null
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_subscriptions_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      recibos: {
        Row: {
          anio: number
          centro_id: string
          cobro_fecha: string | null
          cobro_forma: Database["public"]["Enums"]["metodo_pago"] | null
          cobro_importe_centimos: number | null
          cobro_nota: string | null
          concepto_esporadico: string | null
          created_at: string
          deleted_at: string | null
          deuda_perdida_en: string | null
          deuda_perdida_por: string | null
          deuda_perdida_solicitud_id: string | null
          devolucion_gastos_centimos: number | null
          devolucion_salida: string | null
          devuelto_de_recibo_id: string | null
          diferencia_de_recibo_id: string | null
          es_esporadico: boolean
          estado: Database["public"]["Enums"]["estado_recibo"]
          familia_id: string
          fecha_cobro_banco: string | null
          fecha_devolucion: string | null
          fecha_envio_banco: string | null
          id: string
          mes: number
          metodo: Database["public"]["Enums"]["metodo_pago"] | null
          nino_id: string | null
          total_centimos: number
          updated_at: string
        }
        Insert: {
          anio: number
          centro_id: string
          cobro_fecha?: string | null
          cobro_forma?: Database["public"]["Enums"]["metodo_pago"] | null
          cobro_importe_centimos?: number | null
          cobro_nota?: string | null
          concepto_esporadico?: string | null
          created_at?: string
          deleted_at?: string | null
          deuda_perdida_en?: string | null
          deuda_perdida_por?: string | null
          deuda_perdida_solicitud_id?: string | null
          devolucion_gastos_centimos?: number | null
          devolucion_salida?: string | null
          devuelto_de_recibo_id?: string | null
          diferencia_de_recibo_id?: string | null
          es_esporadico?: boolean
          estado?: Database["public"]["Enums"]["estado_recibo"]
          familia_id: string
          fecha_cobro_banco?: string | null
          fecha_devolucion?: string | null
          fecha_envio_banco?: string | null
          id?: string
          mes: number
          metodo?: Database["public"]["Enums"]["metodo_pago"] | null
          nino_id?: string | null
          total_centimos?: number
          updated_at?: string
        }
        Update: {
          anio?: number
          centro_id?: string
          cobro_fecha?: string | null
          cobro_forma?: Database["public"]["Enums"]["metodo_pago"] | null
          cobro_importe_centimos?: number | null
          cobro_nota?: string | null
          concepto_esporadico?: string | null
          created_at?: string
          deleted_at?: string | null
          deuda_perdida_en?: string | null
          deuda_perdida_por?: string | null
          deuda_perdida_solicitud_id?: string | null
          devolucion_gastos_centimos?: number | null
          devolucion_salida?: string | null
          devuelto_de_recibo_id?: string | null
          diferencia_de_recibo_id?: string | null
          es_esporadico?: boolean
          estado?: Database["public"]["Enums"]["estado_recibo"]
          familia_id?: string
          fecha_cobro_banco?: string | null
          fecha_devolucion?: string | null
          fecha_envio_banco?: string | null
          id?: string
          mes?: number
          metodo?: Database["public"]["Enums"]["metodo_pago"] | null
          nino_id?: string | null
          total_centimos?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "recibos_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibos_deuda_perdida_por_fkey"
            columns: ["deuda_perdida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibos_deuda_perdida_solicitud_id_fkey"
            columns: ["deuda_perdida_solicitud_id"]
            isOneToOne: false
            referencedRelation: "olvido_solicitudes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibos_devuelto_de_recibo_id_fkey"
            columns: ["devuelto_de_recibo_id"]
            isOneToOne: false
            referencedRelation: "recibos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibos_diferencia_de_recibo_id_fkey"
            columns: ["diferencia_de_recibo_id"]
            isOneToOne: false
            referencedRelation: "recibos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibos_familia_id_fkey"
            columns: ["familia_id"]
            isOneToOne: false
            referencedRelation: "familias"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibos_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      recibos_no_generados: {
        Row: {
          anio: number
          centro_id: string
          codigo: string
          created_at: string
          familia_id: string
          id: string
          mes: number
          motivo: string
          nino_id: string | null
          nino_nombre: string
        }
        Insert: {
          anio: number
          centro_id: string
          codigo: string
          created_at?: string
          familia_id: string
          id?: string
          mes: number
          motivo: string
          nino_id?: string | null
          nino_nombre: string
        }
        Update: {
          anio?: number
          centro_id?: string
          codigo?: string
          created_at?: string
          familia_id?: string
          id?: string
          mes?: number
          motivo?: string
          nino_id?: string | null
          nino_nombre?: string
        }
        Relationships: [
          {
            foreignKeyName: "recibos_no_generados_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
        ]
      }
      recibos_remesa: {
        Row: {
          centro_id: string
          created_at: string
          id: string
          recibo_id: string
          remesa_id: string
        }
        Insert: {
          centro_id: string
          created_at?: string
          id?: string
          recibo_id: string
          remesa_id: string
        }
        Update: {
          centro_id?: string
          created_at?: string
          id?: string
          recibo_id?: string
          remesa_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "recibos_remesa_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibos_remesa_recibo_id_fkey"
            columns: ["recibo_id"]
            isOneToOne: false
            referencedRelation: "recibos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recibos_remesa_remesa_id_fkey"
            columns: ["remesa_id"]
            isOneToOne: false
            referencedRelation: "remesas"
            referencedColumns: ["id"]
          },
        ]
      }
      recordatorios: {
        Row: {
          aula_id: string | null
          centro_id: string
          completado_en: string | null
          completado_por: string | null
          creado_por: string
          created_at: string
          descripcion: string | null
          destinatario: Database["public"]["Enums"]["recordatorio_destinatario"]
          erroneo: boolean
          id: string
          nino_id: string | null
          titulo: string
          updated_at: string
          usuario_destinatario_id: string | null
          vencimiento: string | null
        }
        Insert: {
          aula_id?: string | null
          centro_id: string
          completado_en?: string | null
          completado_por?: string | null
          creado_por: string
          created_at?: string
          descripcion?: string | null
          destinatario: Database["public"]["Enums"]["recordatorio_destinatario"]
          erroneo?: boolean
          id?: string
          nino_id?: string | null
          titulo: string
          updated_at?: string
          usuario_destinatario_id?: string | null
          vencimiento?: string | null
        }
        Update: {
          aula_id?: string | null
          centro_id?: string
          completado_en?: string | null
          completado_por?: string | null
          creado_por?: string
          created_at?: string
          descripcion?: string | null
          destinatario?: Database["public"]["Enums"]["recordatorio_destinatario"]
          erroneo?: boolean
          id?: string
          nino_id?: string | null
          titulo?: string
          updated_at?: string
          usuario_destinatario_id?: string | null
          vencimiento?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recordatorios_aula_id_fkey"
            columns: ["aula_id"]
            isOneToOne: false
            referencedRelation: "aulas"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recordatorios_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recordatorios_completado_por_fkey"
            columns: ["completado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recordatorios_creado_por_fkey"
            columns: ["creado_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recordatorios_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recordatorios_usuario_destinatario_id_fkey"
            columns: ["usuario_destinatario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      refirmas_ficha: {
        Row: {
          id: string
          nino_id: string
          pedida_at: string
          pedida_por: string
        }
        Insert: {
          id?: string
          nino_id: string
          pedida_at?: string
          pedida_por: string
        }
        Update: {
          id?: string
          nino_id?: string
          pedida_at?: string
          pedida_por?: string
        }
        Relationships: [
          {
            foreignKeyName: "refirmas_ficha_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refirmas_ficha_pedida_por_fkey"
            columns: ["pedida_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      remesa_fichero_adeudos: {
        Row: {
          end_to_end_id: string
          fichero_id: string
          importe_centimos: number
          mandato_id: string | null
          mndt_id: string
          recibo_id: string
        }
        Insert: {
          end_to_end_id: string
          fichero_id: string
          importe_centimos: number
          mandato_id?: string | null
          mndt_id: string
          recibo_id: string
        }
        Update: {
          end_to_end_id?: string
          fichero_id?: string
          importe_centimos?: number
          mandato_id?: string | null
          mndt_id?: string
          recibo_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "remesa_fichero_adeudos_fichero_id_fkey"
            columns: ["fichero_id"]
            isOneToOne: false
            referencedRelation: "remesa_ficheros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "remesa_fichero_adeudos_recibo_id_fkey"
            columns: ["recibo_id"]
            isOneToOne: false
            referencedRelation: "recibos"
            referencedColumns: ["id"]
          },
        ]
      }
      remesa_ficheros: {
        Row: {
          centro_id: string
          created_at: string
          enviada_at: string | null
          generado_at: string
          id: string
          msg_id: string
          n_adeudos: number
          reabierta_at: string | null
          remesa_id: string
          ruta: string
          sha256: string
          total_centimos: number
        }
        Insert: {
          centro_id: string
          created_at?: string
          enviada_at?: string | null
          generado_at: string
          id?: string
          msg_id: string
          n_adeudos: number
          reabierta_at?: string | null
          remesa_id: string
          ruta: string
          sha256: string
          total_centimos: number
        }
        Update: {
          centro_id?: string
          created_at?: string
          enviada_at?: string | null
          generado_at?: string
          id?: string
          msg_id?: string
          n_adeudos?: number
          reabierta_at?: string | null
          remesa_id?: string
          ruta?: string
          sha256?: string
          total_centimos?: number
        }
        Relationships: [
          {
            foreignKeyName: "remesa_ficheros_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "remesa_ficheros_remesa_id_fkey"
            columns: ["remesa_id"]
            isOneToOne: false
            referencedRelation: "remesas"
            referencedColumns: ["id"]
          },
        ]
      }
      remesas: {
        Row: {
          anio: number
          centro_id: string
          created_at: string
          deleted_at: string | null
          estado: Database["public"]["Enums"]["estado_remesa"]
          fecha_envio_banco: string | null
          fichero_generado_at: string | null
          id: string
          mes: number
          updated_at: string
        }
        Insert: {
          anio: number
          centro_id: string
          created_at?: string
          deleted_at?: string | null
          estado?: Database["public"]["Enums"]["estado_remesa"]
          fecha_envio_banco?: string | null
          fichero_generado_at?: string | null
          id?: string
          mes: number
          updated_at?: string
        }
        Update: {
          anio?: number
          centro_id?: string
          created_at?: string
          deleted_at?: string | null
          estado?: Database["public"]["Enums"]["estado_remesa"]
          fecha_envio_banco?: string | null
          fichero_generado_at?: string | null
          id?: string
          mes?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "remesas_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
        ]
      }
      retencion_ejecuciones: {
        Row: {
          accion: Database["public"]["Enums"]["retencion_accion"]
          bucket: string
          categoria: Database["public"]["Enums"]["retencion_categoria"]
          centro_id: string
          ejecutado_en: string
          id: string
          motivo: string | null
          objetos: number
          ref_id: string | null
          ref_tipo: string | null
        }
        Insert: {
          accion: Database["public"]["Enums"]["retencion_accion"]
          bucket: string
          categoria: Database["public"]["Enums"]["retencion_categoria"]
          centro_id: string
          ejecutado_en?: string
          id?: string
          motivo?: string | null
          objetos?: number
          ref_id?: string | null
          ref_tipo?: string | null
        }
        Update: {
          accion?: Database["public"]["Enums"]["retencion_accion"]
          bucket?: string
          categoria?: Database["public"]["Enums"]["retencion_categoria"]
          centro_id?: string
          ejecutado_en?: string
          id?: string
          motivo?: string | null
          objetos?: number
          ref_id?: string | null
          ref_tipo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "retencion_ejecuciones_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
        ]
      }
      retencion_pasadas: {
        Row: {
          ejecutada_en: string
          id: string
          modo: Database["public"]["Enums"]["retencion_accion"]
          recuentos: Json
        }
        Insert: {
          ejecutada_en?: string
          id?: string
          modo: Database["public"]["Enums"]["retencion_accion"]
          recuentos: Json
        }
        Update: {
          ejecutada_en?: string
          id?: string
          modo?: Database["public"]["Enums"]["retencion_accion"]
          recuentos?: Json
        }
        Relationships: []
      }
      retenciones: {
        Row: {
          centro_id: string
          id: string
          motivo: string
          motivo_tipo: string
          puesta_en: string
          puesta_por: string | null
          quitada_en: string | null
          quitada_motivo: string | null
          quitada_por: string | null
          sujeto_id: string
          sujeto_tipo: Database["public"]["Enums"]["olvido_sujeto_tipo"]
        }
        Insert: {
          centro_id: string
          id?: string
          motivo: string
          motivo_tipo: string
          puesta_en?: string
          puesta_por?: string | null
          quitada_en?: string | null
          quitada_motivo?: string | null
          quitada_por?: string | null
          sujeto_id: string
          sujeto_tipo: Database["public"]["Enums"]["olvido_sujeto_tipo"]
        }
        Update: {
          centro_id?: string
          id?: string
          motivo?: string
          motivo_tipo?: string
          puesta_en?: string
          puesta_por?: string | null
          quitada_en?: string | null
          quitada_motivo?: string | null
          quitada_por?: string | null
          sujeto_id?: string
          sujeto_tipo?: Database["public"]["Enums"]["olvido_sujeto_tipo"]
        }
        Relationships: [
          {
            foreignKeyName: "retenciones_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "retenciones_puesta_por_fkey"
            columns: ["puesta_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "retenciones_quitada_por_fkey"
            columns: ["quitada_por"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      roles_usuario: {
        Row: {
          centro_id: string
          created_at: string
          deleted_at: string | null
          deleted_reason: Database["public"]["Enums"]["motivo_borrado"] | null
          id: string
          rol: Database["public"]["Enums"]["user_role"]
          usuario_id: string
        }
        Insert: {
          centro_id: string
          created_at?: string
          deleted_at?: string | null
          deleted_reason?: Database["public"]["Enums"]["motivo_borrado"] | null
          id?: string
          rol: Database["public"]["Enums"]["user_role"]
          usuario_id: string
        }
        Update: {
          centro_id?: string
          created_at?: string
          deleted_at?: string | null
          deleted_reason?: Database["public"]["Enums"]["motivo_borrado"] | null
          id?: string
          rol?: Database["public"]["Enums"]["user_role"]
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "roles_usuario_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "roles_usuario_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
      rollover_finaliza: {
        Row: {
          centro_id: string
          created_at: string
          created_by: string | null
          curso_academico_id: string
          id: string
          nino_id: string
        }
        Insert: {
          centro_id: string
          created_at?: string
          created_by?: string | null
          curso_academico_id: string
          id?: string
          nino_id: string
        }
        Update: {
          centro_id?: string
          created_at?: string
          created_by?: string | null
          curso_academico_id?: string
          id?: string
          nino_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rollover_finaliza_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rollover_finaliza_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rollover_finaliza_curso_academico_id_fkey"
            columns: ["curso_academico_id"]
            isOneToOne: false
            referencedRelation: "cursos_academicos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rollover_finaliza_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
        ]
      }
      suenos: {
        Row: {
          agenda_id: string
          cantidad: Database["public"]["Enums"]["cantidad_sueno"]
          created_at: string
          hora_fin: string | null
          hora_inicio: string | null
          id: string
          observaciones: string | null
          updated_at: string
        }
        Insert: {
          agenda_id: string
          cantidad: Database["public"]["Enums"]["cantidad_sueno"]
          created_at?: string
          hora_fin?: string | null
          hora_inicio?: string | null
          id?: string
          observaciones?: string | null
          updated_at?: string
        }
        Update: {
          agenda_id?: string
          cantidad?: Database["public"]["Enums"]["cantidad_sueno"]
          created_at?: string
          hora_fin?: string | null
          hora_inicio?: string | null
          id?: string
          observaciones?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "suenos_agenda_id_fkey"
            columns: ["agenda_id"]
            isOneToOne: true
            referencedRelation: "agendas_diarias"
            referencedColumns: ["id"]
          },
        ]
      }
      tarifa_concepto_anio: {
        Row: {
          anio_nacimiento: number
          centro_id: string
          concepto_id: string
          created_at: string
          created_by: string | null
          id: string
          importe_centimos: number
          updated_at: string
        }
        Insert: {
          anio_nacimiento: number
          centro_id: string
          concepto_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          importe_centimos: number
          updated_at?: string
        }
        Update: {
          anio_nacimiento?: number
          centro_id?: string
          concepto_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          importe_centimos?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tarifa_concepto_anio_centro_id_fkey"
            columns: ["centro_id"]
            isOneToOne: false
            referencedRelation: "centros"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tarifa_concepto_anio_concepto_id_fkey"
            columns: ["concepto_id"]
            isOneToOne: false
            referencedRelation: "conceptos_cobro"
            referencedColumns: ["id"]
          },
        ]
      }
      usuarios: {
        Row: {
          consentimiento_privacidad_version: string | null
          consentimiento_terminos_version: string | null
          created_at: string
          deleted_at: string | null
          foto_url: string | null
          id: string
          idioma_preferido: string
          nombre_completo: string
          updated_at: string
        }
        Insert: {
          consentimiento_privacidad_version?: string | null
          consentimiento_terminos_version?: string | null
          created_at?: string
          deleted_at?: string | null
          foto_url?: string | null
          id: string
          idioma_preferido: string
          nombre_completo: string
          updated_at?: string
        }
        Update: {
          consentimiento_privacidad_version?: string | null
          consentimiento_terminos_version?: string | null
          created_at?: string
          deleted_at?: string | null
          foto_url?: string | null
          id?: string
          idioma_preferido?: string
          nombre_completo?: string
          updated_at?: string
        }
        Relationships: []
      }
      vinculos_familiares: {
        Row: {
          created_at: string
          deleted_at: string | null
          deleted_reason: Database["public"]["Enums"]["motivo_borrado"] | null
          descripcion_parentesco: string | null
          id: string
          nino_id: string
          parentesco: Database["public"]["Enums"]["parentesco"]
          permisos: Json
          tipo_vinculo: Database["public"]["Enums"]["tipo_vinculo"]
          updated_at: string
          usuario_id: string
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          deleted_reason?: Database["public"]["Enums"]["motivo_borrado"] | null
          descripcion_parentesco?: string | null
          id?: string
          nino_id: string
          parentesco: Database["public"]["Enums"]["parentesco"]
          permisos?: Json
          tipo_vinculo: Database["public"]["Enums"]["tipo_vinculo"]
          updated_at?: string
          usuario_id: string
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          deleted_reason?: Database["public"]["Enums"]["motivo_borrado"] | null
          descripcion_parentesco?: string | null
          id?: string
          nino_id?: string
          parentesco?: Database["public"]["Enums"]["parentesco"]
          permisos?: Json
          tipo_vinculo?: Database["public"]["Enums"]["tipo_vinculo"]
          updated_at?: string
          usuario_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vinculos_familiares_nino_id_fkey"
            columns: ["nino_id"]
            isOneToOne: false
            referencedRelation: "ninos"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vinculos_familiares_usuario_id_fkey"
            columns: ["usuario_id"]
            isOneToOne: false
            referencedRelation: "usuarios"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _claves_pii_nino: { Args: { p_tabla: string }; Returns: string[] }
      _get_medical_key: { Args: never; Returns: string }
      _get_sepa_key: { Args: never; Returns: string }
      _redactar_auditoria_lista_espera_retro: { Args: never; Returns: number }
      _redactar_auditoria_nino: {
        Args: { p_nino_id: string }
        Returns: undefined
      }
      _redactar_auditoria_ninos_borrados: { Args: never; Returns: number }
      _redactar_jsonb: { Args: { claves: string[]; j: Json }; Returns: Json }
      abrir_documento_mandato: {
        Args: { p_mandato_id: string; p_origen: string }
        Returns: {
          documento_path: string
          fecha_firma: string
          identificador_mandato: string
        }[]
      }
      abrir_mandato_bloqueado: {
        Args: {
          p_centro_id: string
          p_mandato_id: string
          p_motivo: string
          p_motivo_tipo: string
          p_sujeto_id: string
          p_sujeto_tipo: string
        }
        Returns: {
          documento_path: string
          identificador_mandato: string
        }[]
      }
      abrir_purga_cuenta: {
        Args: { p_anios: number; p_centro_id: string; p_usuario_id: string }
        Returns: string
      }
      accesos_datos_bloqueados_centro: {
        Args: { p_centro_id: string }
        Returns: {
          accion: string
          apartados: string[]
          lector_nombre: string
          leido_en: string
          motivo: string
          motivo_tipo: string
          sujeto_id: string
          sujeto_tipo: string
        }[]
      }
      actualizar_familia_nino: {
        Args: { p_nino_id: string; p_patch: Json }
        Returns: string
      }
      actualizar_foto_nino_tutor: {
        Args: { p_foto_path: string; p_nino_id: string }
        Returns: string
      }
      actualizar_identidad_nino_tutor: {
        Args: {
          p_como_nos_conocio?: string
          p_como_nos_conocio_otro?: string
          p_dni?: string
          p_fecha_nacimiento: string
          p_hermanos_lugar?: number
          p_hermanos_total?: number
          p_idioma_principal: string
          p_lugar_nacimiento?: string
          p_nacionalidad: string
          p_nino_id: string
          p_nombre?: string
          p_observaciones_familia?: string
          p_primer_apellido: string
          p_segundo_apellido: string
          p_sexo: Database["public"]["Enums"]["nino_sexo"]
          p_sip?: string
        }
        Returns: string
      }
      adjuntos_huerfanos: {
        Args: never
        Returns: {
          bucket: string
          ruta: string
        }[]
      }
      alertas_medicas: {
        Args: { p_nino_ids: string[] }
        Returns: {
          alergia_grave: boolean
          medicacion: boolean
          nino_id: string
        }[]
      }
      alta_validada_de_nino: { Args: { p_nino_id: string }; Returns: boolean }
      altas_sin_terminar: {
        Args: { p_centro_id: string; p_dias: number }
        Returns: {
          desde: string
          email: string
          estado: string
          familia_nueva: boolean
          nino_id: string
          propuesta: boolean
        }[]
      }
      anadir_cargo_puntual: {
        Args: {
          p_anio: number
          p_centro_id: string
          p_concepto_id?: string
          p_descripcion: string
          p_importe_centimos: number
          p_mes: number
          p_nino_ids: string[]
        }
        Returns: {
          estado: string
          familia_etiqueta: string
          familia_id: string
          nino_id: string
          recibo_id: string
          resultado: string
        }[]
      }
      anular_alta: {
        Args: { p_accion: string; p_actor: string; p_nino_id: string }
        Returns: Json
      }
      aplicar_peticion_servicios: {
        Args: { p_nino_id: string; p_respuestas: Json }
        Returns: number
      }
      archivar_autorizacion: {
        Args: { p_autorizacion_id: string }
        Returns: boolean
      }
      archivar_nino: {
        Args: { p_fecha_baja?: string; p_motivo?: string; p_nino_id: string }
        Returns: Json
      }
      aula_fotos_huerfanas: {
        Args: never
        Returns: {
          ruta: string
        }[]
      }
      avisar_plataforma: {
        Args: { p_clave: string; p_detalle: string; p_tipo: string }
        Returns: undefined
      }
      baja_de_direccion: {
        Args: { p_centro_id: string; p_usuario_id: string }
        Returns: undefined
      }
      baja_nino: {
        Args: { p_motivo?: string; p_nino_id: string }
        Returns: Json
      }
      borrar_info_medica_nino_tutor: {
        Args: { p_nino_id: string }
        Returns: undefined
      }
      borrar_version_documento: {
        Args: { p_version_id: string }
        Returns: string
      }
      buscar_auth_user_por_email: {
        Args: { p_email: string }
        Returns: {
          email: string
          id: string
        }[]
      }
      cancelar_invitacion_tutor2: {
        Args: { p_actor: string; p_email_se_queda?: string; p_nino_id: string }
        Returns: Json
      }
      centro_abierto: {
        Args: { p_centro_id: string; p_fecha: string }
        Returns: boolean
      }
      centro_de_conversacion: {
        Args: { p_conversacion_id: string }
        Returns: string
      }
      centro_de_curso: { Args: { p_curso_id: string }; Returns: string }
      centro_de_remesa: { Args: { p_remesa_id: string }; Returns: string }
      cerrar_curso: { Args: { p_curso_destino_id: string }; Returns: Json }
      cobrar_recibo_con_cheque: {
        Args: {
          p_fecha: string
          p_importe_centimos: number
          p_metodo_diferencia: string
          p_nota: string
          p_recibo_id: string
        }
        Returns: string
      }
      confirmar_peticion_olvido: {
        Args: { p_solicitud_id: string }
        Returns: string
      }
      confirmar_recibo: { Args: { p_recibo_id: string }; Returns: boolean }
      contar_invitaciones_pendientes: {
        Args: { p_centro_id: string }
        Returns: number
      }
      contar_recordatorios_pendientes: {
        Args: { p_centro_id: string }
        Returns: number
      }
      contenido_firmas: {
        Args: { p_firma_ids: string[] }
        Returns: {
          comentario: string
          datos: Json
          firma_id: string
          firma_imagen: string
          ip_address: unknown
          nombre_tecleado: string
          user_agent: string
        }[]
      }
      contenido_firmas_documentos: {
        Args: { p_firma_ids: string[] }
        Returns: {
          firma_id: string
          firma_imagen: string
          ip_address: unknown
          nombre_tecleado: string
          user_agent: string
        }[]
      }
      contenido_firmas_ficha: {
        Args: { p_firma_ids: string[] }
        Returns: {
          firma_id: string
          firma_imagen: string
          ip_address: unknown
          nombre_tecleado: string
          user_agent: string
        }[]
      }
      crear_documento_centro: {
        Args: {
          p_centro_id: string
          p_de_curso: boolean
          p_obligatorio: boolean
          p_orden: number
          p_titulo: string
        }
        Returns: string
      }
      crear_o_anadir_a_familia: {
        Args: {
          p_aula_id: string
          p_centro_id: string
          p_descripcion_parentesco: string
          p_fecha_nacimiento: string
          p_nombre_nino: string
          p_parentesco: string
          p_permisos: Json
          p_primer_apellido_nino: string
          p_segundo_apellido_nino: string
          p_tutor_email: string
          p_tutor_nombre_completo: string
          p_usuario_id: string
        }
        Returns: Json
      }
      crear_recibo_esporadico: {
        Args: {
          p_anio: number
          p_centro_id: string
          p_concepto: string
          p_familia_id: string
          p_lineas: Json
          p_mes: number
          p_metodo: string
          p_nino_id: string
        }
        Returns: string
      }
      crear_vinculo: {
        Args: {
          p_descripcion_parentesco: string
          p_nino_id: string
          p_parentesco: Database["public"]["Enums"]["parentesco"]
          p_permisos: Json
          p_tipo: Database["public"]["Enums"]["tipo_vinculo"]
          p_usuario_id: string
        }
        Returns: string
      }
      cuenta_ha_operado: { Args: { p_usuario_id: string }; Returns: boolean }
      cuentas_a_medias: {
        Args: { p_centro_id: string }
        Returns: {
          bloqueada: boolean
          invitacion_id: string
          usuario_id: string
          version_privacidad: string
          version_terminos: string
        }[]
      }
      cuentas_auth_huerfanas: { Args: never; Returns: string[] }
      cuentas_vencidas: {
        Args: { p_anios: number }
        Returns: {
          centro_id: string
          solicitud_id: string
          usuario_id: string
        }[]
      }
      curso_activo_de_centro: { Args: { p_centro_id: string }; Returns: string }
      dar_de_baja_matricula_ajena: {
        Args: { p_matricula_id: string }
        Returns: Json
      }
      dar_de_baja_profe: {
        Args: {
          p_centro_id: string
          p_motivo: Database["public"]["Enums"]["motivo_borrado"]
          p_usuario_id: string
        }
        Returns: number
      }
      dar_deuda_por_perdida: {
        Args: { p_centimos: number; p_solicitud_id: string }
        Returns: Json
      }
      dar_rol_de_invitacion: {
        Args: {
          p_centro_id: string
          p_rol: Database["public"]["Enums"]["user_role"]
          p_solo_comprobar?: boolean
          p_usuario_id: string
        }
        Returns: string
      }
      dar_vinculos_de_invitacion: {
        Args: {
          p_descripcion_parentesco: string
          p_nino_ids: string[]
          p_parentesco: Database["public"]["Enums"]["parentesco"]
          p_permisos: Json
          p_solo_comprobar?: boolean
          p_tipo: Database["public"]["Enums"]["tipo_vinculo"]
          p_usuario_id: string
        }
        Returns: undefined
      }
      datos_anular_alta: { Args: { p_nino_id: string }; Returns: Json }
      decidir_mandato_propuesto: {
        Args: { p_aprobar: boolean; p_mandato_id: string }
        Returns: string
      }
      declarar_gastos_gestion: {
        Args: {
          p_curso_academico_id: string
          p_forma: string
          p_justificante_path?: string
          p_nino_id: string
        }
        Returns: string
      }
      denegar_consentimiento_imagen: {
        Args: {
          p_ip?: unknown
          p_metodo?: Database["public"]["Enums"]["firma_metodo"]
          p_nino_id: string
          p_tutor: string
          p_user_agent?: string
          p_version: string
        }
        Returns: string
      }
      dentro_de_ventana_edicion: { Args: { p_fecha: string }; Returns: boolean }
      desarchivar_nino: {
        Args: {
          p_aula_id: string
          p_fecha_incorporacion: string
          p_nino_id: string
        }
        Returns: Json
      }
      desconfirmar_recibo: { Args: { p_recibo_id: string }; Returns: boolean }
      deshacer_confirmacion_olvido: {
        Args: { p_solicitud_id: string }
        Returns: undefined
      }
      destruir_consentimientos_cuenta: {
        Args: { p_anios: number; p_simular: boolean }
        Returns: number
      }
      destruir_cuentas_olvidadas: {
        Args: { p_simular: boolean }
        Returns: Json
      }
      destruir_fichero_remesa: {
        Args: { p_anios: number; p_fichero_id: string }
        Returns: number
      }
      destruir_firmas_nino: {
        Args: { p_anios: number; p_nino_id: string }
        Returns: Json
      }
      destruir_fiscal_familia: {
        Args: { p_anios: number; p_familia_id: string }
        Returns: Json
      }
      documentos_centro_admin: { Args: { p_centro_id: string }; Returns: Json }
      documentos_firma_centro: {
        Args: { p_centro_id: string }
        Returns: {
          curso_academico_id: string
          curso_nombre: string
          disponible_desde: string
          documento_id: string
          estado: string
          nino_id: string
          obligatorio: boolean
          titulo: string
          version_id: string
        }[]
      }
      documentos_firma_nino: {
        Args: { p_nino_id: string }
        Returns: {
          curso_academico_id: string
          curso_nombre: string
          de_curso: boolean
          disponible_desde: string
          documento_id: string
          estado: string
          firma_id: string
          firmado_at: string
          metodo_firma: Database["public"]["Enums"]["firma_metodo"]
          numero: number
          obligatorio: boolean
          orden: number
          titulo: string
          version_id: string
        }[]
      }
      editar_documento_centro: {
        Args: {
          p_de_curso: boolean
          p_documento_id: string
          p_obligatorio: boolean
          p_orden: number
          p_retirado: boolean
          p_titulo: string
        }
        Returns: undefined
      }
      es_admin: { Args: { p_centro_id?: string }; Returns: boolean }
      es_admin_de_usuario: { Args: { p_usuario_id: string }; Returns: boolean }
      es_esqueleto_stub_purgable: {
        Args: { p_cutoff: string; p_usuario_id: string }
        Returns: boolean
      }
      es_profe_de_aula: { Args: { p_aula_id: string }; Returns: boolean }
      es_profe_de_evento: { Args: { p_evento_id: string }; Returns: boolean }
      es_profe_de_nino: { Args: { p_nino_id: string }; Returns: boolean }
      es_profe_en_centro: { Args: { p_centro_id: string }; Returns: boolean }
      es_redactor_de_aula: { Args: { p_aula_id: string }; Returns: boolean }
      es_redactor_de_nino: { Args: { p_nino_id: string }; Returns: boolean }
      es_staff_de_usuario: { Args: { p_usuario_id: string }; Returns: boolean }
      es_superusuario_cuenta: {
        Args: { p_usuario_id: string }
        Returns: boolean
      }
      es_tutor_de: { Args: { p_nino_id: string }; Returns: boolean }
      es_tutor_de_familia: { Args: { p_familia_id: string }; Returns: boolean }
      es_tutor_en_aula: { Args: { p_aula_id: string }; Returns: boolean }
      es_tutor_en_centro: {
        Args: { p_centro_id: string; p_tutor_id: string }
        Returns: boolean
      }
      es_tutor_legal_de: { Args: { p_nino_id: string }; Returns: boolean }
      estado_firma_ficha: { Args: { p_nino_id: string }; Returns: Json }
      estado_retencion_nino: {
        Args: {
          p_anios_cuenta: number
          p_anios_expediente: number
          p_anios_firmas: number
          p_anios_fiscal: number
          p_anios_operativa: number
          p_nino_id: string
        }
        Returns: Json
      }
      estructura_del_centro: {
        Args: { p_centro_id: string }
        Returns: {
          aula_id: string
          aula_nombre: string
          persona_nombre: string
          tipo_personal_aula: Database["public"]["Enums"]["tipo_personal_aula"]
        }[]
      }
      existe_consentimiento_imagen: {
        Args: { p_nino_id: string }
        Returns: boolean
      }
      expedientes_vencidos: {
        Args: { p_anios: number }
        Returns: {
          centro_id: string
          nino_id: string
        }[]
      }
      export_datos_sujeto: {
        Args: {
          p_centro_id?: string
          p_sujeto_id: string
          p_sujeto_tipo: string
        }
        Returns: Json
      }
      familia_de_nino: { Args: { p_nino_id: string }; Returns: string }
      familia_ve_aula: { Args: { p_aula_id: string }; Returns: boolean }
      familias_de_mis_aulas: {
        Args: { p_centro_id: string }
        Returns: {
          aula_id: string
          aula_nombre: string
          nino_apellidos: string
          nino_id: string
          nino_nombre: string
          parentesco: Database["public"]["Enums"]["parentesco"]
          telefono: string
          tutor_nombre: string
        }[]
      }
      familias_del_aula: {
        Args: { p_aula_id: string }
        Returns: {
          aula_id: string
          aula_nombre: string
          nino_apellidos: string
          nino_id: string
          nino_nombre: string
          parentesco: Database["public"]["Enums"]["parentesco"]
          telefono: string
          tutor_nombre: string
        }[]
      }
      familias_fiscal_vencidas: {
        Args: { p_anios: number }
        Returns: {
          centro_id: string
          dnis: string[]
          familia_id: string
          mandatos: string[]
        }[]
      }
      ficha_gestion_ninos: {
        Args: { p_nino_ids: string[] }
        Returns: {
          como_nos_conocio: string
          como_nos_conocio_otro: string
          direccion_calle: string
          direccion_ciudad: string
          direccion_cp: string
          direccion_numero: string
          direccion_provincia: string
          dni: string
          estado_civil_familia: Database["public"]["Enums"]["estado_civil"]
          hermanos_lugar: number
          hermanos_total: number
          libro_familia_path: string
          nino_id: string
          notas_admin: string
          observaciones_familia: string
        }[]
      }
      ficha_nino_de_mi_aula: {
        Args: { p_nino_id: string }
        Returns: {
          direccion_calle: string
          direccion_ciudad: string
          direccion_cp: string
          direccion_numero: string
          direccion_provincia: string
          estado_civil_familia: Database["public"]["Enums"]["estado_civil"]
          hermanos_lugar: number
          hermanos_total: number
        }[]
      }
      ficha_para_firmar: { Args: { p_nino_id: string }; Returns: Json }
      fichas_firmadas_sin_validez: {
        Args: { p_centro_id: string }
        Returns: {
          apellidos: string
          firmado_at: string
          nino_id: string
          nombre: string
          refirma_pedida: boolean
        }[]
      }
      fichero_remesa_vigente: {
        Args: { p_remesa_id: string }
        Returns: {
          fichero_id: string
          generado_at: string
          msg_id: string
          ruta: string
          sha256: string
        }[]
      }
      ficheros_remesa_huerfanos: {
        Args: never
        Returns: {
          ruta: string
        }[]
      }
      ficheros_remesa_vencidos: {
        Args: { p_anios: number }
        Returns: {
          fichero_id: string
          ruta: string
        }[]
      }
      fijar_asignaciones_concepto: {
        Args: { p_cambios: Json; p_concepto_id: string }
        Returns: {
          destinatario_id: string
          resultado: string
        }[]
      }
      fijar_dni_tutor: {
        Args: { p_familia_id: string; p_path: string; p_rol_familia: string }
        Returns: string
      }
      fijar_fecha_cobro_recibos: {
        Args: { p_centro_id: string; p_fecha: string; p_recibo_ids: string[] }
        Returns: {
          recibo_id: string
          resultado: string
        }[]
      }
      fijar_gastos_gestion_curso: {
        Args: { p_curso_academico_id: string; p_importe_centimos: number }
        Returns: undefined
      }
      fijar_importe_gastos_gestion: {
        Args: {
          p_curso_academico_id: string
          p_importe_centimos: number
          p_nino_id: string
        }
        Returns: undefined
      }
      fijar_libro_familia_nino: {
        Args: { p_nino_id: string; p_path: string }
        Returns: string
      }
      fijar_sip_documento_nino: {
        Args: { p_nino_id: string; p_path: string }
        Returns: string
      }
      firmar_documento_centro: {
        Args: {
          p_firma_imagen: string
          p_ip_address: unknown
          p_nino_id: string
          p_nombre_tecleado: string
          p_user_agent: string
          p_version_id: string
        }
        Returns: string
      }
      firmar_ficha: {
        Args: {
          p_firma_imagen: string
          p_hash_visto: string
          p_ip_address?: unknown
          p_nino_id: string
          p_nombre_tecleado: string
          p_user_agent?: string
        }
        Returns: string
      }
      firmas_vencidas: {
        Args: { p_anios: number }
        Returns: {
          centro_id: string
          nino_id: string
        }[]
      }
      fondo_vigente_mandato: {
        Args: { p_centro_id: string }
        Returns: {
          ruta: string
          sha256: string
        }[]
      }
      gastos_gestion_nino: {
        Args: { p_nino_id: string }
        Returns: {
          cobrado_at: string
          curso_academico_id: string
          curso_nombre: string
          forma: string
          importe: number
          importe_curso: number
          importe_propio: boolean
          justificante_path: string
          matricula_pendiente: boolean
        }[]
      }
      gastos_gestion_pendientes: {
        Args: { p_centro_id: string }
        Returns: {
          apellidos: string
          con_justificante: boolean
          curso_academico_id: string
          curso_nombre: string
          forma: string
          importe: number
          matricula_pendiente: boolean
          nino_id: string
          nombre: string
        }[]
      }
      generar_recibos_mes: {
        Args: { p_anio: number; p_centro_id: string; p_mes: number }
        Returns: number
      }
      get_datos_acreedor: {
        Args: { p_centro_id: string }
        Returns: {
          bic_acreedor: string
          iban: string
          identificador_acreedor: string
        }[]
      }
      get_info_medica_emergencia: {
        Args: { p_nino_id: string; p_origen?: string }
        Returns: {
          alergias_graves: string
          alergias_leves: string
          medicacion_habitual: string
          medico_familia: string
          notas_emergencia: string
          telefono_emergencia: string
        }[]
      }
      get_mandatos_remesa: {
        Args: { p_remesa_id: string }
        Returns: {
          familia_etiqueta: string
          familia_id: string
          fecha_mandato: string
          iban: string
          identificador_mandato: string
          recibo_id: string
          titular: string
          total_centimos: number
        }[]
      }
      get_motivos_baja_matriculas: {
        Args: { p_nino_ids: string[] }
        Returns: {
          matricula_id: string
          motivo_baja: string
        }[]
      }
      get_recorrido_nino_familia: {
        Args: { p_nino_id: string }
        Returns: {
          aula_nombre: string
          curso_fecha_inicio: string
          curso_id: string
          curso_nombre: string
          estado: Database["public"]["Enums"]["matricula_estado"]
          fecha_alta: string
          fecha_baja: string
          matricula_id: string
        }[]
      }
      guardar_peticion_servicios: {
        Args: { p_nino_id: string; p_respuestas: Json }
        Returns: number
      }
      guardar_tutor: {
        Args: { p_datos: Json; p_familia_id: string; p_rol_familia: string }
        Returns: string
      }
      hoy_madrid: { Args: never; Returns: string }
      idiomas_iso_2letras: { Args: { p_codigos: string[] }; Returns: boolean }
      is_superadmin: { Args: never; Returns: boolean }
      lecturas_ficha_medica: {
        Args: { p_nino_id: string }
        Returns: {
          campos: string[]
          lector_nombre: string
          leida_en: string
          nombre_oculto: boolean
          origen: string
          rol_lector: string
        }[]
      }
      lecturas_mandato_sepa: {
        Args: { p_familia_id: string }
        Returns: {
          identificador_mandato: string
          lector_nombre: string
          leida_en: string
          mandato_id: string
          nombre_oculto: boolean
          origen: string
          rol_lector: string
        }[]
      }
      leer_ficha_firmada: { Args: { p_firma_id: string }; Returns: Json }
      listado_pase_servicios: {
        Args: { p_centro_id: string; p_fecha?: string }
        Returns: {
          apellidos: string
          aula_id: string
          aula_nombre: string
          mensuales: Database["public"]["Enums"]["servicio_diario"][]
          nino_id: string
          nombre: string
          pedidos: Json
        }[]
      }
      listado_pase_servicios_aula: {
        Args: { p_aula_id: string; p_fecha?: string }
        Returns: {
          apellidos: string
          aula_id: string
          aula_nombre: string
          mensuales: Database["public"]["Enums"]["servicio_diario"][]
          nino_id: string
          nombre: string
          pedidos: Json
        }[]
      }
      listar_esqueletos_huerfanos_stub: {
        Args: { p_cutoff: string }
        Returns: {
          centro_id: string
          usuario_id: string
        }[]
      }
      mandatos_sepa_huerfanos: {
        Args: never
        Returns: {
          ruta: string
        }[]
      }
      marcar_cobrado_manual: {
        Args: {
          p_fecha: string
          p_forma: Database["public"]["Enums"]["metodo_pago"]
          p_nota: string
          p_recibo_id: string
        }
        Returns: undefined
      }
      marcar_cobro_gastos_gestion: {
        Args: {
          p_cobrado: boolean
          p_curso_academico_id: string
          p_nino_id: string
        }
        Returns: undefined
      }
      marcar_fallo_cambio_pendiente: {
        Args: { p_cambio: string; p_desde: string; p_motivo: string }
        Returns: boolean
      }
      marcar_matricula_lista: { Args: { p_nino_id: string }; Returns: string }
      marcar_recibo_devuelto: {
        Args: {
          p_fecha: string
          p_gastos_centimos: number
          p_recibo_id: string
        }
        Returns: undefined
      }
      marcar_remesa_enviada: { Args: { p_remesa_id: string }; Returns: number }
      menu_del_dia: {
        Args: { p_centro_id: string; p_fecha: string }
        Returns: {
          comida_postre: string | null
          comida_primero: string | null
          comida_segundo: string | null
          created_at: string
          desayuno: string | null
          fecha: string
          id: string
          media_manana: string | null
          merienda: string | null
          plantilla_id: string
          updated_at: string
        }
        SetofOptions: {
          from: "*"
          to: "menu_dia"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      menu_del_dia_con_motivo: {
        Args: { p_centro_id: string; p_fecha: string }
        Returns: Json
      }
      mes_cerrado: {
        Args: { p_anio: number; p_centro_id: string; p_mes: number }
        Returns: boolean
      }
      mis_peticiones_olvido: {
        Args: never
        Returns: {
          centro_id: string
          centro_nombre: string
          confirmada_en: string
          estado: Database["public"]["Enums"]["olvido_estado"]
          falta: Json
          gracia_hasta: string
          id: string
          inmediato: boolean
          motivo_rechazo: string
          nota_centro: string
          pedida_por_centro: boolean
          pedida_por_mi: boolean
          por_plazo: boolean
          puede_retirar: boolean
          purgado_en: string
          rechazada_en: string
          retirada_en: string
          solicitado_en: string
          sujeto_id: string
          sujeto_nombre: string
          sujeto_tipo: Database["public"]["Enums"]["olvido_sujeto_tipo"]
        }[]
      }
      nino_de_conversacion: {
        Args: { p_conversacion_id: string }
        Returns: string
      }
      nino_de_recibo: { Args: { p_recibo_id: string }; Returns: string }
      nino_toma_comida_solida: { Args: { p_nino_id: string }; Returns: boolean }
      ninos_activos_del_curso: {
        Args: { p_curso_id: string }
        Returns: {
          apellidos: string
          aula_origen_id: string
          fecha_nacimiento: string
          nino_id: string
          nombre: string
        }[]
      }
      ninos_sin_resolver_rollover: {
        Args: { p_curso_destino_id: string }
        Returns: Json
      }
      nombres_de_recogidas: {
        Args: { p_autorizacion_ids: string[] }
        Returns: {
          apellidos: string
          autorizacion_id: string
          de_mi_aula: boolean
          nino_id: string
          nombre: string
        }[]
      }
      nota_peticion_olvido: {
        Args: { p_nota: string; p_solicitud_id: string }
        Returns: undefined
      }
      olvido_destinatarios: {
        Args: { p_solicitud_id: string }
        Returns: {
          usuario_id: string
        }[]
      }
      olvido_es_ultimo_centro: {
        Args: { p_solicitud_id: string }
        Returns: boolean
      }
      olvido_pendientes: {
        Args: never
        Returns: {
          centro_id: string
          gracia_hasta: string
          solicitud_id: string
          sujeto_id: string
          sujeto_tipo: Database["public"]["Enums"]["olvido_sujeto_tipo"]
        }[]
      }
      opciones_olvido: {
        Args: never
        Returns: {
          centro_id: string
          centro_nombre: string
          nombre: string
          sujeto_id: string
          sujeto_tipo: Database["public"]["Enums"]["olvido_sujeto_tipo"]
        }[]
      }
      oposicion_imagen: { Args: { p_nino_id: string }; Returns: boolean }
      otorgar_consentimiento_imagen: {
        Args: {
          p_ip?: unknown
          p_metodo?: Database["public"]["Enums"]["firma_metodo"]
          p_nino_id: string
          p_tutor: string
          p_user_agent?: string
          p_version?: string
        }
        Returns: string
      }
      pedir_olvido_nino: {
        Args: { p_inmediato?: boolean; p_nino_id: string }
        Returns: string
      }
      pedir_olvido_usuario: {
        Args: {
          p_centro_id: string
          p_inmediato?: boolean
          p_usuario_id: string
        }
        Returns: string
      }
      pedir_refirma_ficha: { Args: { p_nino_id: string }; Returns: string }
      personal_bloqueado: {
        Args: { p_centro_id: string }
        Returns: {
          usuario_id: string
        }[]
      }
      pertenece_a_centro: { Args: { p_centro_id: string }; Returns: boolean }
      peticiones_olvido_centro: {
        Args: { p_centro_id: string }
        Returns: {
          confirmada_en: string
          deuda: Json
          estado: Database["public"]["Enums"]["olvido_estado"]
          falta: Json
          gracia_hasta: string
          id: string
          inmediato: boolean
          motivo_rechazo: string
          nota_centro: string
          pedida_por_centro: boolean
          por_plazo: boolean
          purgado_en: string
          rechazada_en: string
          retirada_en: string
          sin_cumplir: boolean
          solicitado_en: string
          solicitado_por_nombre: string
          sujeto_id: string
          sujeto_nombre: string
          sujeto_tipo: Database["public"]["Enums"]["olvido_sujeto_tipo"]
        }[]
      }
      plantillas_fondo_admin: { Args: { p_centro_id: string }; Returns: Json }
      platform_crear_centro: {
        Args: {
          p_curso_fin: string
          p_curso_inicio: string
          p_curso_nombre: string
          p_direccion: string
          p_email_admin: string
          p_email_contacto: string
          p_idioma: string
          p_nombre: string
          p_telefono: string
        }
        Returns: {
          centro_id: string
          invitacion_id: string
        }[]
      }
      platform_invitar_admin: {
        Args: { p_centro_id: string; p_email?: string }
        Returns: string
      }
      platform_metricas: {
        Args: never
        Returns: {
          aulas: number
          centro_id: string
          curso_activo: string
          direccion: number
          familias: number
          invitacion_admin: string
          invitaciones_pendientes: number
          ninos_en_alta: number
          ninos_matriculados: number
          nombre: string
          personal: number
          personal_baja_temporal: number
          sin_admin: boolean
          sin_curso_activo: boolean
        }[]
      }
      poner_retencion: {
        Args: {
          p_centro_id: string
          p_motivo: string
          p_motivo_tipo: string
          p_sujetos: Json
        }
        Returns: Json
      }
      promover_a_titular: {
        Args: { p_familia_tutor_id: string }
        Returns: undefined
      }
      proponer_asignaciones: { Args: { p_centro_id: string }; Returns: number }
      proponer_mandato_sepa: {
        Args: {
          p_acreedor_cid?: string
          p_acreedor_direccion?: string
          p_acreedor_nombre?: string
          p_documento_idioma?: string
          p_documento_path: string
          p_documento_sha256?: string
          p_familia_id: string
          p_fecha_firma: string
          p_firma_imagen: string
          p_iban: string
          p_identificador_mandato: string
          p_ip_address: unknown
          p_metodo?: Database["public"]["Enums"]["firma_metodo"]
          p_nino_id: string
          p_nombre_tecleado: string
          p_plantilla_pdf_version?: number
          p_texto_hash: string
          p_titular: string
          p_titular_direccion?: string
          p_titular_documento?: string
          p_user_agent: string
        }
        Returns: string
      }
      publicacion_etiqueta_hijo_de: {
        Args: { p_publicacion_id: string }
        Returns: boolean
      }
      publicacion_tiene_nino_sin_permiso: {
        Args: { p_publicacion_id: string }
        Returns: boolean
      }
      publicaciones_de_la_familia: {
        Args: { p_centro_id: string; p_limite: number }
        Returns: string[]
      }
      puede_exportar_nino: { Args: { p_nino_id: string }; Returns: boolean }
      puede_participar_conversacion: {
        Args: { p_conversacion_id: string }
        Returns: boolean
      }
      puede_postear_en_conversacion: {
        Args: { p_conversacion_id: string }
        Returns: boolean
      }
      purgar_audit_log: {
        Args: { p_anios: number; p_simular: boolean }
        Returns: number
      }
      purgar_esqueleto_stub_db: {
        Args: { p_cutoff: string; p_usuario_id: string }
        Returns: undefined
      }
      purgar_expediente_nino: {
        Args: { p_anios: number; p_nino_id: string }
        Returns: boolean
      }
      purgar_export_log: {
        Args: { p_anios: number; p_simular: boolean }
        Returns: number
      }
      purgar_fotos_blog_nino: {
        Args: { p_nino_id: string }
        Returns: undefined
      }
      purgar_lecturas_ficha_medica: {
        Args: { p_meses: number; p_simular: boolean }
        Returns: number
      }
      purgar_lista_espera_vencida: {
        Args: { p_anios: number; p_simular: boolean }
        Returns: number
      }
      purgar_operativa_vencida: {
        Args: { p_anios: number; p_simular: boolean }
        Returns: Json
      }
      purgar_sujeto_db: { Args: { p_solicitud_id: string }; Returns: undefined }
      quitar_foto_perfil_nino: { Args: { p_nino_id: string }; Returns: string }
      quitar_retencion: {
        Args: { p_centro_id: string; p_motivo: string; p_sujetos: Json }
        Returns: number
      }
      reabrir_remesa: {
        Args: {
          p_n_recibos: number
          p_remesa_id: string
          p_total_centimos: number
        }
        Returns: Json
      }
      reactivar_profe: {
        Args: { p_centro_id: string; p_usuario_id: string }
        Returns: undefined
      }
      rechazar_peticion_olvido: {
        Args: { p_motivo: string; p_solicitud_id: string }
        Returns: undefined
      }
      recibo_en_remesa: { Args: { p_recibo_id: string }; Returns: boolean }
      reclamar_cambio_pendiente: { Args: { p_cambio: string }; Returns: Json }
      registrar_consentimiento: {
        Args: {
          p_ip?: unknown
          p_metodo?: Database["public"]["Enums"]["firma_metodo"]
          p_nino_id?: string
          p_tipo: Database["public"]["Enums"]["consentimiento_tipo"]
          p_user_agent?: string
          p_usuario_id: string
          p_version: string
        }
        Returns: string
      }
      registrar_entrada_superusuario: {
        Args: { p_centro_id: string }
        Returns: undefined
      }
      registrar_fichero_remesa: {
        Args: {
          p_adeudos: Json
          p_marca: string
          p_msg_id: string
          p_remesa_id: string
          p_ruta: string
          p_sha256: string
        }
        Returns: string
      }
      registrar_firma_documento_presencial: {
        Args: {
          p_ip_address: unknown
          p_nino_id: string
          p_nombre_tecleado: string
          p_user_agent: string
          p_version_id: string
        }
        Returns: string
      }
      registrar_firma_ficha_presencial: {
        Args: {
          p_hash_visto: string
          p_ip_address?: unknown
          p_nino_id: string
          p_nombre_tecleado: string
          p_tutor: string
          p_user_agent?: string
        }
        Returns: string
      }
      registrar_mandato_sepa: {
        Args: {
          p_acreedor_cid?: string
          p_acreedor_direccion?: string
          p_acreedor_nombre?: string
          p_documento_idioma?: string
          p_documento_path: string
          p_documento_sha256?: string
          p_familia_id: string
          p_fecha_firma: string
          p_firma_imagen: string
          p_iban: string
          p_identificador_mandato: string
          p_ip_address: unknown
          p_metodo?: Database["public"]["Enums"]["firma_metodo"]
          p_nino_id: string
          p_nombre_tecleado: string
          p_plantilla_pdf_version?: number
          p_texto_hash: string
          p_titular: string
          p_titular_direccion?: string
          p_titular_documento?: string
          p_user_agent: string
        }
        Returns: string
      }
      registrar_plantilla_fondo: {
        Args: {
          p_bytes: number
          p_centro_id: string
          p_paginas: number
          p_plantilla_version: number
          p_sha256: string
          p_tipo: string
        }
        Returns: string
      }
      registrar_version_documento: {
        Args: {
          p_bytes: number
          p_curso_academico_id: string
          p_documento_id: string
          p_pide_refirma?: boolean
          p_sha256: string
        }
        Returns: string
      }
      reinvitar_alta: {
        Args: { p_actor: string; p_email: string; p_nino_id: string }
        Returns: Json
      }
      reordenar_lista_espera: {
        Args: { p_curso: string; p_orden: string[] }
        Returns: number
      }
      reproponer_asignaciones: { Args: { p_centro_id: string }; Returns: Json }
      resolver_aviso_plataforma: { Args: { p_id: string }; Returns: boolean }
      resolver_desborde_beca: {
        Args: { p_desborde_id: string; p_restos: Json; p_via: string }
        Returns: number
      }
      resolver_devolucion: {
        Args: {
          p_fecha: string
          p_nota: string
          p_recibo_id: string
          p_salida: string
        }
        Returns: string
      }
      resolver_etiqueta_imagen: {
        Args: { p_media_etiqueta_id: string }
        Returns: number
      }
      resolver_sobrante_cheque: {
        Args: { p_recibo_id: string; p_via: string }
        Returns: string
      }
      resumen_reabrir_remesa: { Args: { p_remesa_id: string }; Returns: Json }
      retenciones_centro: {
        Args: { p_centro_id: string }
        Returns: {
          motivo: string
          motivo_tipo: string
          puesta_en: string
          puesta_por_nombre: string
          quitada_en: string
          quitada_motivo: string
          quitada_por_nombre: string
          sujeto_id: string
          sujeto_nombre: string
          sujeto_tipo: string
        }[]
      }
      retirar_denegacion_imagen: {
        Args: { p_nino_id: string; p_tutor: string }
        Returns: number
      }
      retirar_peticion_olvido: {
        Args: { p_solicitud_id: string }
        Returns: undefined
      }
      revocar_acceso_familia: { Args: { p_familia_id: string }; Returns: Json }
      revocar_consentimiento: {
        Args: { p_tipo: Database["public"]["Enums"]["consentimiento_tipo"] }
        Returns: string
      }
      revocar_consentimiento_imagen: {
        Args: { p_nino_id: string }
        Returns: number
      }
      ruta_version_documento_nino: {
        Args: { p_nino_id: string; p_version_id: string }
        Returns: string
      }
      servicios_alta: {
        Args: { p_nino_id: string }
        Returns: {
          concepto_id: string
          importe_centimos: number
          nombre: string
          servicio: Database["public"]["Enums"]["servicio_diario"]
          tipo_concepto: Database["public"]["Enums"]["tipo_concepto"]
        }[]
      }
      set_datos_acreedor: {
        Args: {
          p_bic_acreedor: string
          p_centro_id: string
          p_iban: string
          p_identificador_acreedor: string
        }
        Returns: undefined
      }
      set_info_medica_emergencia_cifrada: {
        Args: {
          p_alergias_graves: string
          p_alergias_leves: string
          p_medicacion_habitual: string
          p_medico_familia: string
          p_nino_id: string
          p_notas_emergencia: string
          p_telefono_emergencia: string
        }
        Returns: string
      }
      set_info_medica_emergencia_cifrada_tutor: {
        Args: {
          p_alergias_graves: string
          p_alergias_leves: string
          p_medicacion_habitual: string
          p_medico_familia: string
          p_nino_id: string
          p_notas_emergencia: string
          p_reemplazar?: boolean
          p_telefono_emergencia: string
        }
        Returns: string
      }
      sip_de_ninos: {
        Args: { p_nino_ids: string[] }
        Returns: {
          nino_id: string
          sip: string
          sip_documento_path: string
          ve_documento: boolean
        }[]
      }
      solicitar_olvido_nino: {
        Args: { p_inmediato?: boolean; p_nino_id: string }
        Returns: string
      }
      solicitar_olvido_usuario: {
        Args: {
          p_centro_id: string
          p_inmediato?: boolean
          p_usuario_id: string
        }
        Returns: string
      }
      sujetos_bloqueados: {
        Args: { p_centro_id: string }
        Returns: {
          aula: string
          bloqueado_desde: string
          curso: string
          familia: string
          sujeto_id: string
          sujeto_tipo: string
        }[]
      }
      sujetos_retencion: {
        Args: { p_centro_id: string }
        Returns: {
          aula: string
          desde: string
          estado: string
          familia: string
          motivo_tipo: string
          nombre: string
          retenido_desde: string
          sujeto_id: string
          sujeto_tipo: string
        }[]
      }
      sustituir_mandato_sepa: {
        Args: {
          p_acreedor_cid?: string
          p_acreedor_direccion?: string
          p_acreedor_nombre?: string
          p_documento_idioma?: string
          p_documento_path: string
          p_documento_sha256?: string
          p_familia_id: string
          p_fecha_firma: string
          p_firma_imagen: string
          p_iban: string
          p_identificador_mandato: string
          p_ip_address: unknown
          p_metodo?: Database["public"]["Enums"]["firma_metodo"]
          p_nino_id: string
          p_nombre_tecleado: string
          p_plantilla_pdf_version?: number
          p_texto_hash: string
          p_titular: string
          p_titular_direccion?: string
          p_titular_documento?: string
          p_user_agent: string
        }
        Returns: string
      }
      telefonos_familia_de_nino: {
        Args: { p_nino_id: string }
        Returns: {
          nombre_completo: string
          rol_familia: string
          telefono: string
        }[]
      }
      tiene_consentimiento: {
        Args: {
          p_tipo: Database["public"]["Enums"]["consentimiento_tipo"]
          p_usuario_id: string
        }
        Returns: boolean
      }
      tiene_consentimiento_imagen: {
        Args: { p_nino_id: string }
        Returns: boolean
      }
      tiene_permiso_sobre: {
        Args: { p_nino_id: string; p_permiso: string }
        Returns: boolean
      }
      tipo_de_dia: {
        Args: { p_centro_id: string; p_fecha: string }
        Returns: Database["public"]["Enums"]["tipo_dia_centro"]
      }
      titular_mandatos: {
        Args: { p_ids: string[] }
        Returns: {
          firma_imagen: string
          id: string
          ip_address: unknown
          nombre_tecleado: string
          titular: string
          titular_direccion: string
          titular_documento: string
          user_agent: string
        }[]
      }
      traspasar_admin: {
        Args: { p_centro_id: string; p_nueva_admin: string }
        Returns: undefined
      }
      tutores_de_familia: {
        Args: { p_familia_id: string }
        Returns: {
          direccion_calle: string
          direccion_ciudad: string
          direccion_cp: string
          direccion_numero: string
          dni_documento_path: string
          dni_numero: string
          email: string
          empresa: string
          es_yo: boolean
          estudios: string
          fecha_nacimiento: string
          id: string
          nombre_completo: string
          rol_familia: string
          telefono: string
          tiene_cuenta: boolean
          ve_personales: boolean
          ve_telefono: boolean
        }[]
      }
      tutores_de_nino_de_mi_aula: {
        Args: { p_nino_id: string }
        Returns: {
          descripcion_parentesco: string
          direccion_calle: string
          direccion_ciudad: string
          direccion_cp: string
          direccion_numero: string
          nombre: string
          parentesco: Database["public"]["Enums"]["parentesco"]
          telefono: string
          tipo_vinculo: Database["public"]["Enums"]["tipo_vinculo"]
        }[]
      }
      usuario_actual: { Args: never; Returns: string }
      usuario_es_audiencia_anuncio: {
        Args: { p_anuncio_id: string }
        Returns: boolean
      }
      usuario_es_audiencia_anuncio_row: {
        Args: {
          p_ambito: Database["public"]["Enums"]["ambito_anuncio"]
          p_aula_id: string
          p_autor_id: string
          p_centro_id: string
        }
        Returns: boolean
      }
      usuario_es_audiencia_autorizacion_row: {
        Args: {
          p_ambito: Database["public"]["Enums"]["autorizacion_ambito"]
          p_aula_id: string
          p_centro_id: string
          p_es_plantilla: boolean
          p_evento_id: string
          p_nino_id: string
          p_tipo: Database["public"]["Enums"]["tipo_autorizacion"]
        }
        Returns: boolean
      }
      usuario_es_audiencia_cita_row: {
        Args: {
          p_centro_id: string
          p_cita_id: string
          p_organizador_id: string
        }
        Returns: boolean
      }
      usuario_es_audiencia_evento_row: {
        Args: {
          p_ambito: Database["public"]["Enums"]["ambito_evento"]
          p_aula_id: string
          p_centro_id: string
          p_nino_id: string
        }
        Returns: boolean
      }
      usuario_es_audiencia_informe_row: {
        Args: {
          p_centro_id: string
          p_estado: Database["public"]["Enums"]["estado_informe"]
          p_nino_id: string
        }
        Returns: boolean
      }
      usuario_es_invitado_cita: {
        Args: { p_cita_id: string }
        Returns: boolean
      }
      usuario_ve_publicacion_row: {
        Args: {
          p_aula_id: string
          p_centro_id: string
          p_publicacion_id: string
        }
        Returns: boolean
      }
      validar_alta: {
        Args: { p_fecha_incorporacion: string; p_matricula_id: string }
        Returns: string
      }
      ver_datos_bloqueados: {
        Args: {
          p_accion?: string
          p_centro_id: string
          p_motivo: string
          p_motivo_tipo: string
          p_sujeto_id: string
          p_sujeto_tipo: string
        }
        Returns: Json
      }
    }
    Enums: {
      ambito_anuncio: "aula" | "centro"
      ambito_evento: "centro" | "aula" | "nino"
      audit_accion: "INSERT" | "UPDATE" | "DELETE"
      autorizacion_ambito: "nino" | "aula" | "centro"
      autorizacion_estado: "borrador" | "publicada" | "anulada"
      beca_desborde_estado: "pendiente" | "resuelto"
      beca_desborde_via: "reducir" | "transferencia" | "resto"
      beca_tramo_estado: "pendiente" | "aplicada" | "anulada"
      beca_tramo_origen: "normal" | "resto"
      beca_transferencia_estado: "pendiente" | "realizada"
      cantidad_comida: "todo" | "mayoria" | "mitad" | "poco" | "nada"
      cantidad_deposicion: "mucha" | "normal" | "poca"
      cantidad_sueno: "nada" | "poco" | "media_siesta" | "casi_toda" | "toda"
      cita_estado: "programada" | "cancelada"
      confirmacion_estado: "pendiente" | "confirmado" | "rechazado"
      consentimiento_tipo:
        | "terminos"
        | "privacidad"
        | "imagen"
        | "datos_medicos"
        | "imagen_denegada"
      consistencia_deposicion: "normal" | "dura" | "blanda" | "diarrea"
      control_esfinteres:
        | "panal_completo"
        | "transicion"
        | "sin_panal_diurno"
        | "sin_panal_total"
      curso_estado: "planificado" | "activo" | "cerrado"
      estado_asistencia: "presente" | "ausente" | "llegada_tarde"
      estado_cambio_pendiente: "pendiente" | "aprobado" | "rechazado"
      estado_campana_informe: "abierta" | "cerrada"
      estado_civil:
        | "casados"
        | "separados"
        | "divorciados"
        | "pareja_de_hecho"
        | "soltero"
        | "viudo"
      estado_general_agenda: "bien" | "regular" | "mal" | "mixto"
      estado_informe: "borrador" | "publicado"
      estado_lista_espera: "en_espera" | "invitado" | "descartado"
      estado_mandato_sepa: "activo" | "revocado" | "propuesto" | "rechazado"
      estado_plantilla_informe: "activa" | "archivada"
      estado_plantilla_menu: "borrador" | "publicada" | "archivada"
      estado_recibo:
        | "borrador"
        | "pendiente_procesar"
        | "enviado_banco"
        | "devuelto"
        | "cobrado_manual"
      estado_remesa: "borrador" | "enviada"
      evento_estado: "programado" | "cancelado"
      firma_decision: "firmado" | "rechazado" | "revocado"
      firma_metodo: "digital" | "presencial" | "checkbox"
      humor_agenda: "feliz" | "tranquilo" | "inquieto" | "triste" | "cansado"
      lactancia_estado:
        | "materna"
        | "biberon"
        | "mixta"
        | "finalizada"
        | "no_aplica"
      matricula_estado: "pendiente" | "lista" | "activa" | "baja"
      metodo_pago: "sepa" | "efectivo" | "transferencia" | "cheque_guarderia"
      momento_comida: "desayuno" | "media_manana" | "comida" | "merienda"
      motivo_ausencia:
        | "enfermedad"
        | "cita_medica"
        | "vacaciones"
        | "familiar"
        | "otro"
      motivo_borrado:
        | "baja_nino"
        | "revocacion_familia"
        | "purga_rgpd"
        | "solicitud_olvido"
        | "paso_a_superusuario"
        | "baja_direccion"
        | "traspaso_admin"
        | "baja_temporal"
        | "salida_centro"
      nino_sexo: "F" | "M" | "X"
      olvido_estado: "pendiente" | "confirmada" | "rechazada" | "retirada"
      olvido_sujeto_tipo: "usuario" | "nino"
      parentesco:
        | "madre"
        | "padre"
        | "abuela"
        | "abuelo"
        | "tia"
        | "tio"
        | "hermana"
        | "hermano"
        | "cuidadora"
        | "otro"
      periodo_informe:
        | "trimestre_1"
        | "trimestre_2"
        | "trimestre_3"
        | "fin_curso"
      politica_firmantes:
        | "uno_principal"
        | "todos_los_principales"
        | "cualquiera"
      recordatorio_destinatario:
        | "familia_individual"
        | "familias_aula"
        | "familias_centro"
        | "profe_individual"
        | "profes_centro"
        | "personal"
      retencion_accion: "simulado" | "purgado"
      retencion_categoria:
        | "dni_recogida"
        | "foto_perfil_nino"
        | "foto_blog_exclusiva"
        | "esqueleto_huerfano"
      rsvp_estado: "pendiente" | "aceptado" | "rechazado"
      servicio_diario: "comedor" | "matinera" | "vespertina"
      tipo_alimentacion:
        | "omnivora"
        | "vegetariana"
        | "vegana"
        | "sin_lactosa"
        | "sin_gluten"
        | "otra"
      tipo_autorizacion:
        | "salida"
        | "medicacion"
        | "recogida"
        | "autorizacion_imagenes"
      tipo_biberon: "materna" | "formula" | "agua" | "infusion" | "zumo"
      tipo_cita:
        | "reunion_familia"
        | "reunion_clase"
        | "reunion_claustro"
        | "visita"
      tipo_concepto: "mensual" | "diario" | "esporadico"
      tipo_conversacion: "profe_familia" | "admin_familia"
      tipo_deposicion: "pipi" | "caca" | "mixto"
      tipo_dia_centro:
        | "lectivo"
        | "festivo"
        | "vacaciones"
        | "escuela_verano"
        | "escuela_navidad"
        | "jornada_reducida"
        | "cerrado"
      tipo_evento: "excursion" | "reunion" | "fiesta" | "vacaciones" | "otro"
      tipo_personal_aula: "coordinadora" | "profesora" | "tecnico" | "apoyo"
      tipo_vinculo:
        | "tutor_legal_principal"
        | "tutor_legal_secundario"
        | "autorizado"
        | "admin"
      user_role: "admin" | "profe" | "tutor_legal" | "autorizado" | "directora"
      valoracion_item_informe: "conseguido" | "en_proceso" | "no_iniciado"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      ambito_anuncio: ["aula", "centro"],
      ambito_evento: ["centro", "aula", "nino"],
      audit_accion: ["INSERT", "UPDATE", "DELETE"],
      autorizacion_ambito: ["nino", "aula", "centro"],
      autorizacion_estado: ["borrador", "publicada", "anulada"],
      beca_desborde_estado: ["pendiente", "resuelto"],
      beca_desborde_via: ["reducir", "transferencia", "resto"],
      beca_tramo_estado: ["pendiente", "aplicada", "anulada"],
      beca_tramo_origen: ["normal", "resto"],
      beca_transferencia_estado: ["pendiente", "realizada"],
      cantidad_comida: ["todo", "mayoria", "mitad", "poco", "nada"],
      cantidad_deposicion: ["mucha", "normal", "poca"],
      cantidad_sueno: ["nada", "poco", "media_siesta", "casi_toda", "toda"],
      cita_estado: ["programada", "cancelada"],
      confirmacion_estado: ["pendiente", "confirmado", "rechazado"],
      consentimiento_tipo: [
        "terminos",
        "privacidad",
        "imagen",
        "datos_medicos",
        "imagen_denegada",
      ],
      consistencia_deposicion: ["normal", "dura", "blanda", "diarrea"],
      control_esfinteres: [
        "panal_completo",
        "transicion",
        "sin_panal_diurno",
        "sin_panal_total",
      ],
      curso_estado: ["planificado", "activo", "cerrado"],
      estado_asistencia: ["presente", "ausente", "llegada_tarde"],
      estado_cambio_pendiente: ["pendiente", "aprobado", "rechazado"],
      estado_campana_informe: ["abierta", "cerrada"],
      estado_civil: [
        "casados",
        "separados",
        "divorciados",
        "pareja_de_hecho",
        "soltero",
        "viudo",
      ],
      estado_general_agenda: ["bien", "regular", "mal", "mixto"],
      estado_informe: ["borrador", "publicado"],
      estado_lista_espera: ["en_espera", "invitado", "descartado"],
      estado_mandato_sepa: ["activo", "revocado", "propuesto", "rechazado"],
      estado_plantilla_informe: ["activa", "archivada"],
      estado_plantilla_menu: ["borrador", "publicada", "archivada"],
      estado_recibo: [
        "borrador",
        "pendiente_procesar",
        "enviado_banco",
        "devuelto",
        "cobrado_manual",
      ],
      estado_remesa: ["borrador", "enviada"],
      evento_estado: ["programado", "cancelado"],
      firma_decision: ["firmado", "rechazado", "revocado"],
      firma_metodo: ["digital", "presencial", "checkbox"],
      humor_agenda: ["feliz", "tranquilo", "inquieto", "triste", "cansado"],
      lactancia_estado: [
        "materna",
        "biberon",
        "mixta",
        "finalizada",
        "no_aplica",
      ],
      matricula_estado: ["pendiente", "lista", "activa", "baja"],
      metodo_pago: ["sepa", "efectivo", "transferencia", "cheque_guarderia"],
      momento_comida: ["desayuno", "media_manana", "comida", "merienda"],
      motivo_ausencia: [
        "enfermedad",
        "cita_medica",
        "vacaciones",
        "familiar",
        "otro",
      ],
      motivo_borrado: [
        "baja_nino",
        "revocacion_familia",
        "purga_rgpd",
        "solicitud_olvido",
        "paso_a_superusuario",
        "baja_direccion",
        "traspaso_admin",
        "baja_temporal",
        "salida_centro",
      ],
      nino_sexo: ["F", "M", "X"],
      olvido_estado: ["pendiente", "confirmada", "rechazada", "retirada"],
      olvido_sujeto_tipo: ["usuario", "nino"],
      parentesco: [
        "madre",
        "padre",
        "abuela",
        "abuelo",
        "tia",
        "tio",
        "hermana",
        "hermano",
        "cuidadora",
        "otro",
      ],
      periodo_informe: [
        "trimestre_1",
        "trimestre_2",
        "trimestre_3",
        "fin_curso",
      ],
      politica_firmantes: [
        "uno_principal",
        "todos_los_principales",
        "cualquiera",
      ],
      recordatorio_destinatario: [
        "familia_individual",
        "familias_aula",
        "familias_centro",
        "profe_individual",
        "profes_centro",
        "personal",
      ],
      retencion_accion: ["simulado", "purgado"],
      retencion_categoria: [
        "dni_recogida",
        "foto_perfil_nino",
        "foto_blog_exclusiva",
        "esqueleto_huerfano",
      ],
      rsvp_estado: ["pendiente", "aceptado", "rechazado"],
      servicio_diario: ["comedor", "matinera", "vespertina"],
      tipo_alimentacion: [
        "omnivora",
        "vegetariana",
        "vegana",
        "sin_lactosa",
        "sin_gluten",
        "otra",
      ],
      tipo_autorizacion: [
        "salida",
        "medicacion",
        "recogida",
        "autorizacion_imagenes",
      ],
      tipo_biberon: ["materna", "formula", "agua", "infusion", "zumo"],
      tipo_cita: [
        "reunion_familia",
        "reunion_clase",
        "reunion_claustro",
        "visita",
      ],
      tipo_concepto: ["mensual", "diario", "esporadico"],
      tipo_conversacion: ["profe_familia", "admin_familia"],
      tipo_deposicion: ["pipi", "caca", "mixto"],
      tipo_dia_centro: [
        "lectivo",
        "festivo",
        "vacaciones",
        "escuela_verano",
        "escuela_navidad",
        "jornada_reducida",
        "cerrado",
      ],
      tipo_evento: ["excursion", "reunion", "fiesta", "vacaciones", "otro"],
      tipo_personal_aula: ["coordinadora", "profesora", "tecnico", "apoyo"],
      tipo_vinculo: [
        "tutor_legal_principal",
        "tutor_legal_secundario",
        "autorizado",
        "admin",
      ],
      user_role: ["admin", "profe", "tutor_legal", "autorizado", "directora"],
      valoracion_item_informe: ["conseguido", "en_proceso", "no_iniciado"],
    },
  },
} as const
