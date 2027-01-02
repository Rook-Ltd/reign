import { useI18n } from '@/i18n'
import { redesignCopy } from '@/i18n/redesign-copy'
import type { BundledLocale } from '@/i18n/types'

export interface AskReignCopy {
  /** The row, naming exactly what will be sent. */
  row: (text: string) => string
  /** The question is held until the connection is back. */
  waiting: string
  /** No chat could be opened, so nothing was sent. */
  notSent: string
  /** The chat is open, but the message was refused: it waits in that chat's box. */
  keptInChat: string
  /** No chat could be opened for a message that was only going to wait there. */
  notOpened: string
}

const copy: Record<BundledLocale, AskReignCopy> = {
  en: {
    row: text => `Ask Reign: “${text}”`,
    waiting: 'Reign is still connecting. Your question is sent as soon as it is ready.',
    notSent: 'Your question was not sent.',
    keptInChat: 'Your question was not sent. It is waiting in the message box.',
    notOpened: 'The new chat could not be opened. Nothing was sent.'
  },
  de: {
    row: text => `Reign fragen: „${text}“`,
    waiting: 'Reign verbindet sich noch. Deine Frage wird gesendet, sobald es bereit ist.',
    notSent: 'Deine Frage wurde nicht gesendet.',
    keptInChat: 'Deine Frage wurde nicht gesendet. Sie steht noch im Nachrichtenfeld.',
    notOpened: 'Der neue Chat konnte nicht geöffnet werden. Es wurde nichts gesendet.'
  },
  es: {
    row: text => `Preguntar a Reign: “${text}”`,
    waiting: 'Reign todavía se está conectando. Tu pregunta se enviará en cuanto esté listo.',
    notSent: 'Tu pregunta no se envió.',
    keptInChat: 'Tu pregunta no se envió. Sigue en el cuadro de mensaje.',
    notOpened: 'No se pudo abrir el chat nuevo. No se envió nada.'
  },
  fr: {
    row: text => `Demander à Reign : « ${text} »`,
    waiting: 'Reign se connecte encore. Votre question sera envoyée dès qu’il sera prêt.',
    notSent: 'Votre question n’a pas été envoyée.',
    keptInChat: 'Votre question n’a pas été envoyée. Elle est restée dans le champ de message.',
    notOpened: 'La nouvelle discussion n’a pas pu s’ouvrir. Rien n’a été envoyé.'
  },
  ja: {
    row: text => `Reign に質問: 「${text}」`,
    waiting: 'Reign は接続中です。準備ができ次第、質問を送信します。',
    notSent: '質問は送信されませんでした。',
    keptInChat: '質問は送信されませんでした。メッセージ欄に残っています。',
    notOpened: '新しいチャットを開けませんでした。何も送信されていません。'
  },
  ru: {
    row: text => `Спросить Reign: «${text}»`,
    waiting: 'Reign ещё подключается. Вопрос будет отправлен, как только он будет готов.',
    notSent: 'Вопрос не отправлен.',
    keptInChat: 'Вопрос не отправлен. Он остался в поле сообщения.',
    notOpened: 'Не удалось открыть новый чат. Ничего не отправлено.'
  },
  zh: {
    row: text => `询问 Reign：“${text}”`,
    waiting: 'Reign 仍在连接。准备就绪后会立即发送你的问题。',
    notSent: '你的问题未发送。',
    keptInChat: '你的问题未发送，仍保留在消息框中。',
    notOpened: '无法打开新聊天。没有发送任何内容。'
  },
  'zh-hant': {
    row: text => `詢問 Reign：「${text}」`,
    waiting: 'Reign 仍在連線。準備就緒後會立即傳送你的問題。',
    notSent: '你的問題未傳送。',
    keptInChat: '你的問題未傳送，仍保留在訊息框中。',
    notOpened: '無法開啟新聊天。沒有傳送任何內容。'
  },
  ar: {
    row: text => `اسأل Reign: "${text}"`,
    waiting: 'ما زال Reign يتصل. سيُرسل سؤالك فور جاهزيته.',
    notSent: 'لم يُرسل سؤالك.',
    keptInChat: 'لم يُرسل سؤالك. ما زال في مربع الرسالة.',
    notOpened: 'تعذّر فتح المحادثة الجديدة. لم يُرسل أي شيء.'
  }
}

export const askReignCopy = redesignCopy('askReign', copy)

export function useAskReignCopy(): AskReignCopy {
  const { locale } = useI18n()

  return askReignCopy(locale)
}
