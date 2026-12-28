import {
  TODOS_LOS_ROLES_CLINICA,
  TipoClinicaId,
} from '@/lib/especialidades-clinica';

export interface HorarioDia {
  inicio: string;
  fin: string;
}

export interface HorarioAtencion {
  lunes: HorarioDia;
  martes: HorarioDia;
  miercoles: HorarioDia;
  jueves: HorarioDia;
  viernes: HorarioDia;
}

export interface DoctorForm {
  id: string;
  nombre: string;
  id_calendario_google: string;
  especialidad: string;
  rol: string;
}

export interface ClinicaFormData {
  nombre_clinica: string;
  tipo_clinica: TipoClinicaId;
  telefono: string;
  email: string;
  phone_number_id: string;
  waba_id: string;
  display_phone_number: string;
  verified_name: string;
  direccion: string;
  ciudad: string;
  maps: string;
  timezone: string;
  horas_recordatorio: number;
  duracion_cita_minutos: number;
  horario_atencion: HorarioAtencion;
}

export interface AccessFormData {
  email: string;
  password: string;
}

export const DIAS_SEMANA: { key: keyof HorarioAtencion; label: string }[] = [
  { key: 'lunes', label: 'Lunes' },
  { key: 'martes', label: 'Martes' },
  { key: 'miercoles', label: 'Miércoles' },
  { key: 'jueves', label: 'Jueves' },
  { key: 'viernes', label: 'Viernes' },
];

export const TIMEZONES: string[] = [
  'Europe/Madrid',
  'Atlantic/Canary',
  'Europe/Lisbon',
  'Europe/Paris',
  'Europe/London',
  'America/Mexico_City',
  'America/Bogota',
  'America/Lima',
  'America/Santiago',
  'America/Argentina/Buenos_Aires',
  'America/New_York',
];

export const ROLES_DOCTOR: { value: string; label: string }[] = TODOS_LOS_ROLES_CLINICA;

export const HORARIO_POR_DEFECTO: HorarioAtencion = {
  lunes: { inicio: '09:00', fin: '20:00' },
  martes: { inicio: '09:00', fin: '20:00' },
  miercoles: { inicio: '09:00', fin: '20:00' },
  jueves: { inicio: '09:00', fin: '20:00' },
  viernes: { inicio: '09:00', fin: '15:00' },
};