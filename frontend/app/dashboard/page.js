"use client";
import { AiMessage, AiText, UserBubble } from "../../components/chat";
import { FileProgress, UploadZone } from "../../components/ui/file-upload";
import { Notice } from "../../components/ui/notice";
import { useDashboard } from "../../lib/dashboard";

/** New chat. Once the upload is saved, the layout moves on to that invoice's own page. */
export default function NewChatPage() {
  const { upload, openPicker } = useDashboard();
  return (
    <>
      {!upload && (
        <>
          <AiMessage><AiText>Upload an invoice. I will extract it and score it. An admin makes the final decision.</AiText></AiMessage>
          <UploadZone onClick={openPicker} />
        </>
      )}
      {upload && <UserBubble filename={upload.filename} />}
      {upload && (
        <AiMessage key={upload.error ? "error" : "progress"}>
          {upload.error
            ? <Notice className="max-w-lg rounded-2xl">{upload.error}</Notice>
            : <FileProgress name={upload.filename} progress={upload.progress} auditing={!!upload.invoiceId} />}
        </AiMessage>
      )}
    </>
  );
}
