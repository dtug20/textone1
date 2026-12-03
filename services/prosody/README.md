# Dịch vụ nhấn cụm cho web TTS (bản thử)

Web tạo **cả câu** bằng Viterbox hoặc Chatterbox theo giọng đã chọn, rồi gửi WAV đến dịch vụ này. Whisper-small ước lượng mốc của cụm. Dịch vụ trả WAV cùng thời lượng với cao độ được nâng tối đa **1 hoặc 2 bán âm**, hoặc với đường bao âm lượng theo chế độ cũ. Nếu cụm không căn được mốc, dịch vụ trả lỗi 422.

## Chạy cục bộ

Máy đã có môi trường `tmp/viterbox-venv` và model Whisper-small trong `tmp/prosody-models/whisper-cache`. Trong một PowerShell riêng từ gốc repo:

```powershell
$env:PROSODY_API_KEY = '<chuỗi bí mật riêng cho local>'
$env:PROSODY_DEVICE = 'cuda'
$env:HF_HOME = (Resolve-Path 'tmp/prosody-models/whisper-cache').Path
& tmp/viterbox-venv/Scripts/python.exe -m pip install praat-parselmouth==0.4.7
& tmp/viterbox-venv/Scripts/python.exe -m uvicorn services.prosody.emphasis_service:app --host 127.0.0.1 --port 18805
```

Trong cấu hình server web, đặt `PROSODY_API_URL=http://127.0.0.1:18805` và `PROSODY_API_KEY` **cùng giá trị**. Web còn cần cấu hình DB, R2, Clerk và backend TTS sẵn có; dịch vụ này không thay chúng. Chạy migration `20261201000100_generation_prosody` trên DB của môi trường thử trước khi dùng giao diện. Không công khai dịch vụ prosody ra Internet nếu chưa có lớp mạng và quản lý khóa phù hợp.

Sau khi cập nhật dịch vụ, đặt `PROSODY_PITCH_ENABLED=true` trên server web. Trên trang tạo giọng, bôi đen cụm và bấm **Đánh dấu cụm đã chọn**. Web chọn sẵn **Nhấn nhẹ (+1)**. Có thể chuyển sang **Nhấn mạnh (+2)**. Lịch sử nạp lại mức đã dùng từ `prosodySpec`; mỗi lượt tạo ghi một WAV kết quả. Khi cờ tắt hoặc thiếu URL/khóa, người dùng vẫn có thể nghe các bản đã lưu.

Để đo tốc độ, đặt `TTS_TIMING_ENABLED=true` trên server web và tìm dòng `[tts-timing]` sau lượt tạo thành công. Các số đo tính bằng mili giây. `ttsMs` gồm thời gian gọi backend và nhận WAV. `prosodyMs` gồm cả lượt gọi dịch vụ chỉnh âm. `prosodyStagesMs` tách chờ khóa, nạp Whisper, căn mốc, chỉnh âm và mã hóa WAV. `uploadMs` là thời gian tải WAV lên R2, còn `databaseMs` là thời gian tạo bản ghi và cập nhật đường dẫn R2.

Kiểm tra model và API không cần bật server:

```powershell
& tmp/viterbox-venv/Scripts/python.exe -m unittest tests.python.test_prosody_service -v
& tmp/viterbox-venv/Scripts/python.exe scripts/prosody_service_smoke.py
```

Smoke dùng khóa giả cục bộ và WAV demo trong `tmp/`; không đọc R2. Ở lần chạy 01/12/2026, output của service có cùng SHA-256 với bản +1,5 dB từ script thử (`ce79c4f0…`), mốc 2,08–3,06 giây. Đây là kiểm tra kỹ thuật, chưa phải kiểm thử end-to-end của web.

## Giới hạn của bản đầu

- Một cụm duy nhất xuất hiện một lần trong văn bản, tối đa 12 từ; văn bản tối đa 300 ký tự; WAV tối đa 30 giây, 3 MB, mono/stereo 8–48 kHz. Các request TTS bình thường không dùng prosody vẫn giữ giới hạn web hiện tại.
- Mốc Whisper là **ước lượng** và có thể sai, nhất là từ cuối sát mép audio hoặc giọng clone lạ. API từ chối khi không tìm được cụm duy nhất; cần kiểm tra nghe trước khi coi tính năng đạt chất lượng.
- Chỉnh cao độ hỗ trợ WAV mono, dùng Praat để nâng tương đối đường cao độ trong vùng đã căn và chuyển tiếp ở mép. Vùng phải có đủ điểm cao độ hữu thanh và đủ biên độ dự phòng. Chọn một cụm và giữ nguyên nhịp của câu.
- Chưa thử end-to-end với giọng `SYSTEM`/`CUSTOM` qua DB/R2/backend TTS thật vì cấu hình và mã backend TTS triển khai không có trong workspace. Việc ghi `prosodySpec` cần migration ở môi trường chạy.

Model [openai/whisper-small](https://huggingface.co/openai/whisper-small) được ghim revision `973afd24965f72e36ca33b3055d56a652f456b4d` trong code dịch vụ. Tệp model được cache ngoài Git.
