# Bản thử nhấn từ/cụm bằng Viterbox cục bộ — 01/12/2026

**Trạng thái:** đã tạo audio ứng viên để nghe đánh giá; chưa kết luận nhấn mạnh nghe đúng, giữ giọng hay dùng được trên web. Thực hiện trên nhánh `feat/web-prosody-emphasis` từ HEAD `8fea3b2`, cây làm việc có thay đổi chưa commit. Không có dịch vụ nào được giữ chạy sau các lệnh thử.

## Điều kiện và dữ liệu

- Viterbox upstream cục bộ tại commit `ab17113`, checkpoint `dolly-vn/viterbox` snapshot `6ddcc1430e2c1c67c5cf8e5c30b2c6952e6191db`, RTX 3050 6 GB. Hai WAV tham chiếu là mẫu đi kèm clone upstream. Chúng **không phải** giọng `SYSTEM` và `CUSTOM` đã kiểm tra qua web; chưa xác minh quyền dùng ngoài thử nghiệm cục bộ. Tệp tham chiếu và đầu ra chỉ ở `tmp/` bị Git bỏ qua.
- Câu thử: “Hôm nay chúng ta sẽ bắt đầu một hành trình rất thú vị.” Cụm đánh dấu: “rất thú vị.”
- Script tạo âm thanh bằng model: `scripts/prosody_viterbox_spike.py`. Script chỉnh vùng thời gian trên WAV: `scripts/prosody_emphasis_spike.py`. Cả hai là bản thử local, không có API/web hay căn chỉnh từ với audio.

## Hai cách đã chạy

| Cách | Thao tác | Điều đo được | Điều chưa biết |
|---|---|---|---|
| A — Sinh lại cụm | Sinh cả câu với `exaggeration=0.5`. Sinh riêng phần trước với 0.5 và “rất thú vị.” **hai lần** ở 0.5 và 1.0, cùng mẫu giọng/seed; ghép hai bản bằng crossfade 15 ms. | Có WAV đọc liền, bản tách mặc định và bản tách tăng biểu cảm cho hai mẫu tham chiếu. So **hai bản tách** để tách ảnh hưởng của `exaggeration` khỏi ảnh hưởng của việc chia câu. | Cụm có thực sự được nghe như nhấn mạnh không; chỗ nối có tự nhiên, có mất ngữ cảnh/đổi giọng không. `exaggeration` không phải lệnh nhấn từ chính xác. |
| B — Chỉnh vùng audio | Trên bản đọc liền của mẫu thứ nhất, chọn **thủ công** vùng 2,0–2,9 giây, kéo dài bằng phase vocoder ở tỷ lệ 0,88, cân bằng RMS và tăng 1,5 dB, crossfade 15 ms. | Vùng được chọn dài từ 0,900 lên 1,023 giây; RMS vùng xử lý tăng 1,50 dB so với vùng đầu vào; không phải giảm âm lượng do kéo giãn. | Vùng này **chưa được căn chỉnh** với cụm “rất thú vị.”; chưa biết có méo tiếng hoặc nghe thành nhấn ngữ điệu không. |

| Mẫu tham chiếu upstream | Bản đọc liền | Hai bản ghép (mặc định / tăng biểu cảm) | VRAM PyTorch cao nhất |
|---|---:|---:|---:|
| Mẫu 1 | 3,080 giây | 3,705 / 3,705 giây | 3265,5 MiB |
| Mẫu 2 | 3,020 giây | 3,785 / 3,785 giây | 3272,7 MiB |

Các số ở bảng là **một lần chạy**, lấy từ manifest `tmp/prosody-spike/viterbox-phrase-a/report.json` và `tmp/prosody-spike/viterbox-phrase-b/report.json`; không phải benchmark hay điểm chất lượng. Bản ghép dài hơn bản đọc liền vì model sinh lại hai đoạn riêng. Hai bản ghép cùng mẫu có thời lượng bằng nhau nhưng waveform khác nhau khi đổi `exaggeration`; RMS của riêng cụm ở mẫu 1 là 0,09509 (mặc định) và 0,09608 (tăng biểu cảm), mẫu 2 là 0,07419 và 0,07687. Chênh lệch nhỏ này **không chứng minh người nghe nhận ra điểm nhấn**. Khi chạy lại, WAV đọc liền không còn cùng SHA-256 dù script đặt lại seed 42; chưa xác định nguyên nhân, vì thế không tuyên bố tính tái lập bit-perfect. Mỗi cặp `split-normal`/`split-focus` được tạo trong cùng lần chạy. Ứng viên B đã được tạo lại từ bản đọc liền mới nhất và nằm ở `tmp/prosody-spike/viterbox-phrase-a/timed-focus.wav`, số đo ở tệp `.json` cùng tên.

## Tệp để nghe đối chiếu

| Nội dung | Đường dẫn local |
|---|---|
| Mẫu 1, đọc liền | `tmp/prosody-spike/viterbox-phrase-a/whole.wav` |
| Mẫu 1, tách cụm nhưng giữ mức biểu cảm mặc định | `tmp/prosody-spike/viterbox-phrase-a/split-normal.wav` |
| Mẫu 1, tách cụm và tăng mức biểu cảm | `tmp/prosody-spike/viterbox-phrase-a/split-focus.wav` |
| Mẫu 1, chỉnh vùng 2,0–2,9 giây | `tmp/prosody-spike/viterbox-phrase-a/timed-focus.wav` |
| Mẫu 2, đọc liền/tách mặc định/tăng biểu cảm | `tmp/prosody-spike/viterbox-phrase-b/whole.wav`, `tmp/prosody-spike/viterbox-phrase-b/split-normal.wav`, `tmp/prosody-spike/viterbox-phrase-b/split-focus.wav` |

Khi nghe, trước tiên so **split-normal** với **split-focus** để hỏi mức biểu cảm 1.0 có làm cụm nổi bật hơn 0.5 không; sau đó so với **whole** để xét chỗ nối và độ tự nhiên. Cần ghi riêng: có còn giống cùng người nói không, có từ mất/lặp hoặc chỗ ghép nghe cứng không, và dấu thanh tiếng Việt có đúng không. Chưa có phiếu nghe hay người nghe; **không ghi kết quả nghe giả định**. Chưa có timestamp đúng của từ/cụm trên bản đọc liền, nên ứng viên B chỉ kiểm tra thuật toán xử lý vùng thời gian.

## Phản hồi nghe đầu tiên và hướng tiếp theo

Ngày 01/12/2026, người dùng nghe các bản mẫu 1 và báo: **focus với normal nghe khá giống nhau; bản whole truyền cảm và ổn hơn**. Đây là nhận xét của một người nghe trong trao đổi, chưa phải phép thử mù hay kết quả tổng quát cho model. Nó cho thấy bản tách cụm hiện tại chưa đáp ứng mục tiêu nghe thử. Hướng phát triển tiếp theo là giữ audio nguyên câu và thử chỉnh cục bộ **sau khi căn chỉnh đúng từ/cụm**; không đưa cách tách cụm lên web ở trạng thái hiện tại.

Sau khi nghe hai bản chỉnh theo mốc từ, người dùng bổ sung: ở bản `whole`, “rất thú vị” hơi nhẹ; ở các bản chỉnh mới cụm này có vẻ được nhấn hơn, nhưng bản `aligned-slower` làm tiếng tại vùng cần nhấn bị **vỡ**. Kiểm tra mẫu PCM cho thấy đỉnh của `aligned-slower` là 0,6713 và không có mẫu gần ngưỡng clipping 0,98; do đó không có bằng chứng là vỡ do cắt đỉnh số. Nguyên nhân cụ thể chưa được xác định; phase vocoder hoặc chỗ nối có thể góp phần. Bỏ kéo giãn khỏi ứng viên sản phẩm hiện tại và tiếp tục kiểm tra đường bao âm lượng không đổi thời gian. Không diễn giải nhận xét này thành kết quả đo chất lượng tổng quát.

## Bản thử giữ audio nguyên câu sau phản hồi

`scripts/prosody_align_whisper.py` dùng model [openai/whisper-small](https://huggingface.co/openai/whisper-small), revision `973afd24965f72e36ca33b3055d56a652f456b4d`, qua Transformers 4.46.3 để ước lượng mốc từ, đọc trực tiếp mảng WAV sau khi đổi về 16 kHz. Model và cache nằm trong `tmp/prosody-models/`; trang model ghi giấy phép Apache 2.0. Model nhận đúng câu thử và ước lượng “rất” 2,08–2,36 giây, “thú” 2,36–2,56 giây, “vị” 2,56–3,06 giây trên bản `whole.wav` dài 3,08 giây. Manifest: `tmp/prosody-spike/viterbox-phrase-a/whisper-words.json`. Whisper cảnh báo chưa dự đoán chắc mốc kết thúc, nên **mốc từ cuối sát biên tệp cần nghe kiểm tra**; đây là ước lượng ASR, chưa phải căn chỉnh được xác nhận thủ công.

Từ cùng bản `whole.wav` và vùng ước lượng 2,08–3,06 giây đã tạo:

| Ứng viên | Cách chỉnh | Số đo kỹ thuật | Tệp |
|---|---|---|---|
| `aligned-gain-only` | Tăng 1,5 dB với đường bao 15 ms; giữ nguyên thời gian và các mẫu ngoài vùng chọn. | WAV vẫn dài 3,080 giây; RMS của vùng tăng 1,50 dB trước đường bao biên; kiểm tra các mẫu ngoài vùng giống bản gốc. | `tmp/prosody-spike/viterbox-phrase-a/aligned-gain-only.wav` |
| `aligned-slower` | Kéo vùng xuống tốc độ 0,94 bằng phase vocoder, cân bằng RMS rồi tăng 1,0 dB, ghép biên 15 ms. | Vùng 0,980 thành 1,043 giây; WAV cuối dài 3,113 giây; không clipping theo manifest. | `tmp/prosody-spike/viterbox-phrase-a/aligned-slower.wav` |

Các số này chứng minh xử lý đúng vùng thời gian **theo mốc model ước lượng**; chưa chứng minh người nghe nhận ra nhấn mạnh, giọng không méo hoặc dấu thanh vẫn đúng. Đặc biệt `gain-only` chỉ đổi độ lớn, có thể nghe như tăng âm lượng thay vì nhấn ngữ điệu. Cần nghe so với `whole.wav` và xác nhận mốc từ trước khi đưa phương án nào lên web. Tệp JSON cùng tên WAV lưu tham số, hash đầu vào/đầu ra và phép đo.

Sau phản hồi về tiếng vỡ ở bản `slower`, script đặt mặc định `tempo=1.0` để **không kéo giãn**. Từ cùng `whole.wav` và cùng vùng 2,08–3,06 giây, đã tạo ba mức thử chỉ thay đổi âm lượng với đường bao 15 ms:

Người dùng sau đó nghe mức chỉnh này và nhận xét **“nghe có vẻ ổn rồi đó”**. Đây là phản hồi đủ để chọn +1,5 dB làm mức mặc định của bản thử web, chưa phải đánh giá mù hoặc phép đo ngữ điệu.

| Mức thử | Tệp | Độ dài toàn câu | Đỉnh PCM |
|---|---|---:|---:|
| +0,75 dB | `tmp/prosody-spike/viterbox-phrase-a/aligned-gain-soft.wav` | 3,080 giây | 0,5298 |
| +1,50 dB | `tmp/prosody-spike/viterbox-phrase-a/aligned-gain-only.wav` | 3,080 giây | 0,5776 |
| +2,50 dB | `tmp/prosody-spike/viterbox-phrase-a/aligned-gain-strong.wav` | 3,080 giây | 0,6481 |

Ba bản có cùng hash đầu vào, không có mẫu gần ngưỡng clipping 0,98 và giữ nguyên các mẫu ngoài vùng đánh dấu. Các mức dB chỉ là **ứng viên nghe thử**, chưa phải ngưỡng giao diện đã chốt. Bản `slower` được giữ làm bằng chứng lỗi nghe, không dùng làm ứng viên sản phẩm.

Kiểm tra thêm không cần sinh lại TTS: với mẫu giọng upstream thứ hai, Whisper nhận cùng câu và ước lượng “rất thú vị” ở 2,00–3,00 giây; bản +1,5 dB trong vùng này vẫn dài 3,020 giây, đỉnh PCM 0,7119 (`tmp/prosody-spike/viterbox-phrase-b/aligned-gain-only.wav`). Với cụm nằm giữa câu “bắt đầu” ở mẫu thứ nhất, mốc ước lượng 1,04–1,44 giây; bản +1,5 dB vẫn dài 3,080 giây (`tmp/prosody-spike/viterbox-phrase-a/aligned-middle-gain.wav`). Cả hai là kiểm tra kỹ thuật trên **mẫu upstream**, chưa phải đánh giá nghe hoặc kiểm chứng giọng `SYSTEM`/`CUSTOM` qua web.

## Lệnh tái chạy

Các lệnh sau dùng môi trường Python và model đã có trong `tmp/`:

```powershell
& tmp/viterbox-venv/Scripts/python.exe scripts/prosody_viterbox_spike.py `
  --viterbox-root tmp/viterbox-local `
  --checkpoint-dir tmp/viterbox-models/hub/models--dolly-vn--viterbox/snapshots/6ddcc1430e2c1c67c5cf8e5c30b2c6952e6191db `
  --reference tmp/viterbox-local/wavs/00c3bca9-4885-4b2e-8139-10e09df6143c.wav `
  --output-dir tmp/prosody-spike/viterbox-phrase-a `
  --prefix 'Hôm nay chúng ta sẽ bắt đầu một hành trình' `
  --emphasis 'rất thú vị.'

& tmp/viterbox-venv/Scripts/python.exe scripts/prosody_emphasis_spike.py `
  --input tmp/prosody-spike/viterbox-phrase-a/whole.wav `
  --output tmp/prosody-spike/viterbox-phrase-a/timed-focus.wav `
  --start 2.0 --end 2.9 --tempo 0.88 --gain-db 1.5
```

## Bước kế tiếp để đưa lên web

1. Nghe và ghi nhận so sánh audio. Nếu cả hai cách không tạo được điểm nhấn tự nhiên, thử model có điều khiển ngữ điệu tốt hơn; không biến các slider chung thành nút “nhấn từ” khi chưa có bằng chứng.
2. Căn chỉnh văn bản với WAV thật để biết ranh giới từ/cụm, kiểm tra thủ công các mốc tiếng Việt; sau đó mới thử ứng viên B tại đúng từ/cụm được chọn.
3. Có mã backend `/generate` hiện đang phục vụ web hoặc adapter được kiểm soát, rồi kiểm tra cùng mẫu giọng ở web (`SYSTEM`/`CUSTOM`) và quyền truy cập. Chưa có mã backend đó trong repo ứng dụng, nên chưa thể gọi hai WAV trên là kết quả end-to-end.
