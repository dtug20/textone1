# Kế hoạch điều khiển nhấn nhá cho TTS trên web

**Trạng thái.** Đã có bản thử local, luồng chỉnh cao độ trên web và phép đo thời gian từng bước.

**Ngày lập.** 01/12/2026. Nhánh triển khai là `feat/web-prosody-emphasis`.

**Phạm vi do sinh viên chọn:** trang tạo tiếng nói từ văn bản, áp dụng cho cả giọng `SYSTEM` (có sẵn) và `CUSTOM` (mẫu tải lên). **Ưu tiên bản thử đầu: nhấn mạnh từ/cụm từ**. Extension không nằm trong đợt này.

## 1. Hiện trạng và đánh giá khả thi

| Nhu cầu | Hiện trạng từ mã nguồn | Đánh giá |
|---|---|---|
| Chọn đúng giọng | `generations.create` kiểm tra quyền với `voiceId`, rồi gửi cùng `r2ObjectKey` dưới tên `voice_key` tới Viterbox/Chatterbox. Cả `SYSTEM` và `CUSTOM` đi qua cùng router. | Có một điểm tích hợp chung cho điều khiển ngữ điệu. Cần xác minh backend thật dùng đúng `voice_key` trước khi đánh giá chất lượng. |
| Ngắt nghỉ | Web đang gửi `sentence_pause_ms: 500` cố định cho Viterbox, không có dấu ngắt do người dùng đặt. Viterbox upstream có khoảng nghỉ giữa **câu**, không có API nghỉ chính xác sau từ bất kỳ. | Có thể làm ổn định ở ranh giới câu/cụm bằng cách chia văn bản, sinh âm thanh với cùng giọng và ghép khoảng lặng; độ tự nhiên tại chỗ ghép phải nghe thử. |
| Nhấn mạnh | Giao diện hiện có temperature, top P, top K, repetition penalty cho toàn request. Viterbox nhận exaggeration/CFG cố định; Chatterbox Turbo upstream có thẻ biểu cảm, nhưng chưa thấy API nhấn chính xác từ được chọn. | Bản thử đầu so sánh cả **từ** và **cụm**; mức nào đạt chất lượng mới đưa vào web. Không thể cam kết chỉ bằng các slider hiện có. |
| Cao độ theo từ | Không có span/timestamp của từ trong `Generation` hoặc phản hồi TTS. | Cần căn chỉnh văn bản với audio sau khi sinh rồi chỉnh đường F0 cục bộ, hoặc thay backend bằng model có điều khiển ngữ điệu theo đơn vị nhỏ. Đây là phần rủi ro nhất, nhất là dấu thanh tiếng Việt. |
| Lưu và phát lại | `Generation` lưu text, voice, engine và slider toàn câu; trang chi tiết nạp lại các trường đó. | Cần lưu bản mô tả ngữ điệu có phiên bản và cho phép phát lại/chỉnh từ lịch sử. |

Nguồn kiểm tra: `src/features/text-to-speech/components/text-to-speech-form.tsx`, `src/features/text-to-speech/data/sliders.ts`, `src/trpc/routers/generations.ts`, `prisma/schema.prisma`. [Viterbox upstream](https://github.com/iamdinhthuan/viterbox-tts/blob/main/README.md) công bố `sentence_pause_ms`, `exaggeration` và `cfg_weight` ở cấp lượt sinh; [Chatterbox Turbo upstream](https://github.com/resemble-ai/chatterbox/blob/master/src/chatterbox/tts_turbo.py) cảnh báo CFG/exaggeration không được hỗ trợ trong biến thể Turbo. [Tài liệu Chatterbox](https://github.com/resemble-ai/chatterbox/blob/master/README.md) nêu các thẻ biểu cảm. Backend `/generate` của deployment hiện không có mã trong repo, vì vậy khả năng cụ thể của deployment còn phải xác minh.

## 2. Kết quả sản phẩm mong muốn

Người dùng chọn giọng có sẵn hoặc giọng đã tải lên, nhập văn bản rồi đánh dấu trực tiếp trên văn bản:

- **Nhấn cụm/từ này:** người nghe nhận ra điểm nổi bật trong câu mà lời vẫn rõ, giọng vẫn giống mẫu. Đây là ưu tiên bản thử đầu; thử cả từ lẫn cụm, chỉ đưa mức chi tiết đạt chất lượng vào giao diện chính.
- **Đọc chậm/nhanh ở cụm này:** thay thời lượng mà không đổi cao độ trung bình quá mức. Có thể là một thành phần của nhấn mạnh nếu nghe tự nhiên.
- **Nghỉ sau vị trí này:** hệ thống thêm khoảng im lặng tại ranh giới được chọn. Web hiện gửi `sentence_pause_ms: 500` tới Viterbox cho nghỉ giữa câu (hiệu lực trên backend triển khai cần xác minh), nhưng chưa cho đặt nghỉ trong câu; nhánh Chatterbox không nhận tham số đó. Nghỉ thủ công làm sau nhấn mạnh.
- **Cao/thấp ở từ này:** chỉnh cao độ tương đối với giọng người nói và giữ hình dạng dấu thanh tiếng Việt. Đây là mục tiêu nghiên cứu sau khi có căn chỉnh đáng tin cậy.

Ví dụ thao tác: nhập “Xin chào, hôm nay chúng ta bắt đầu.”, chọn “hôm nay” để nhấn và nghe so sánh **mặc định / đã chỉnh**. Giao diện hiển thị chú thích màu và nút bỏ/khôi phục điều khiển; không buộc người dùng gõ thẻ kỹ thuật vào câu.

Các mức, đơn vị và giới hạn thực tế cần chốt sau thử nghiệm âm thanh; không đặt ngưỡng chất lượng trước khi có căn cứ. `[MISSING: mức điều khiển, giới hạn độ dài/cụm và tiêu chí đạt được nhóm xác nhận trước khi đo]`.

## 3. Cách làm được đề xuất

| Phương án | Ưu điểm | Hạn chế | Vai trò |
|---|---|---|---|
| Chỉ điều chỉnh slider hiện có hoặc thêm dấu câu | Thay đổi ít. | Không đặt được độ nghỉ/cao độ tại từ chọn; model có thể diễn giải dấu câu khác nhau. | Baseline để so sánh. |
| Chia theo cụm, sinh lại cụm được đánh dấu với cùng model/cùng `voice_key`, rồi ghép WAV | Có thể tạo nhấn theo cụm nếu model phản hồi với tham số biểu cảm/nhịp; dùng cho hai loại giọng. | Tăng số lần suy luận; chỗ ghép và cụm quá ngắn dễ đổi âm sắc, nghe cứng; không bảo đảm đúng từ chọn. | Ứng viên A của bản thử nhấn mạnh. |
| Sinh cả câu rồi căn chỉnh từ với âm thanh và hậu xử lý F0/thời lượng/năng lượng | Giữ ngữ cảnh cả câu, có đường tới điều khiển theo từ. | Cần aligner và xử lý âm thanh tốt; sai ranh giới gây méo, chỉnh pitch tiếng Việt có thể đổi dấu thanh. | Ứng viên B của bản thử nhấn mạnh; chỉ đưa lên web khi nghe đạt. |
| Huấn luyện/chuyển sang model điều khiển ngữ điệu theo âm vị/từ | Có thể điều khiển trực tiếp khi sinh. | Cần model, dữ liệu, GPU và nghiên cứu riêng; chưa có trong repo. | Phương án thay thế nếu hậu xử lý không đạt. |

**Quyết định kỹ thuật đề xuất:** thử hai cách nhấn mạnh cạnh nhau trước khi thiết kế UI hoàn chỉnh: (A) sinh lại cụm với cùng giọng và ghép vào câu; (B) sinh cả câu, căn chỉnh vùng được chọn và chỉnh nhẹ nhịp/năng lượng/F0 với chuyển tiếp mượt. So sánh trên cả từ và cụm, hai loại giọng, rồi chỉ chọn cách nghe rõ điểm nhấn mà không làm sai lời/đổi giọng. Nếu hai cách đều không đạt, thử model hỗ trợ điều khiển ngữ điệu trực tiếp; không giả định các slider hiện tại làm được việc này. Nghiên cứu về TTS có điều khiển mô tả F0, năng lượng và thời lượng là các biến liên quan đến ngữ điệu, nhưng không bảo đảm phương pháp đó tương thích ngay với Viterbox/Chatterbox của sản phẩm. [Nguồn nghiên cứu](https://arxiv.org/abs/2106.08352).

## 4. Thiết kế dữ liệu và luồng xử lý

1. Giữ **văn bản gốc** và một `prosodySpec` có phiên bản riêng. Mỗi dấu điều khiển gắn vào một ranh giới hoặc đoạn văn bản xác định; sửa văn bản phải cập nhật hoặc làm mất hiệu lực dấu cũ để tránh đặt nhầm vị trí. Server kiểm tra các đoạn không vượt văn bản, không chồng chéo bất hợp lệ và nằm trong giới hạn tài nguyên.
2. Form gửi `text`, `voiceId`, các slider cũ và `prosodySpec` tới router. Router vẫn kiểm tra giọng `SYSTEM`/`CUSTOM` theo tổ chức trước khi tạo âm thanh. Một yêu cầu của người dùng có thể tạo ra nhiều lượt suy luận nội bộ, nên quota phải tính theo khối lượng công việc thực hoặc giới hạn số cụm; mức hiện tại `12` yêu cầu/phút/tổ chức chỉ đếm request ngoài.
3. Backend TTS nhận **cùng mẫu giọng** cho các lượt sinh. Bản thử nhấn mạnh so sánh sinh lại cụm rồi ghép với xử lý biên và sinh cả câu rồi chỉnh cục bộ vùng đã căn chỉnh; chỉ sau khi đo/nghe mới chọn đường xử lý cho sản phẩm. Ưu tiên để backend chuyên xử lý âm thanh thực hiện suy luận và xử lý WAV; tránh cho Next.js giữ nhiều WAV/đợi nhiều request trong một lượt server. Ghi thời gian, model, seed/cấu hình và lý do fallback khi một điều khiển không được hỗ trợ.
4. Lưu WAV cuối vào R2 và lưu `prosodySpec`/phiên bản bộ xử lý trong `Generation` bằng migration. Trang lịch sử nạp lại cấu hình để sửa và tạo lại; bản ghi cũ không có `prosodySpec` vẫn phát bình thường.
5. Với điều khiển theo từ, tạo bản âm thanh nguyên câu, căn chỉnh từ với waveform, rồi thử thay đổi F0/thời lượng/năng lượng ở vùng đã chọn với chuyển tiếp mượt. [WhisperX](https://github.com/m-bain/whisperX/blob/main/whisperx/alignment.py) hiện liệt kê model căn chỉnh tiếng Việt; tính chính xác trên giọng tổng hợp của project phải đo riêng. Không đổi cao độ tuyệt đối theo Hz cho mọi giọng; điều khiển nên tương đối với giọng gốc và giữ đường nét của dấu thanh.

**Phụ thuộc chặn tích hợp:** mã backend `/generate` và cách nó lấy `voice_key` từ R2 chưa có trong repo ứng dụng. Cần lấy mã đó hoặc làm adapter cục bộ có xác thực để thử; không nên thiết kế UI như thể backend đã hỗ trợ `prosodySpec`. Mẫu WAV thử cần có quyền sử dụng và đủ thời lượng mà web chấp nhận.

## 5. Các mốc thực hiện theo thứ tự

| Mốc | Việc làm | Bằng chứng để chuyển sang mốc sau |
|---|---|---|
| P0 — Chốt đường TTS thật | Xác minh backend Viterbox/Chatterbox, `voice_key`→WAV mẫu, model/checkpoint; chạy cùng một văn bản với giọng `SYSTEM` và `CUSTOM`, cho tiếng Việt và tiếng Anh. | Manifest request, WAV và phiên bản backend; xác nhận mỗi giọng được dùng đúng, không tự rơi về giọng mặc định. |
| P1 — Bản thử nhấn từ/cụm | Làm cặp audio baseline/đã nhấn bằng hai cách A/B nêu trên. Đo ranh giới từ, nhịp, F0 và năng lượng; nghe thử các từ có dấu thanh tiếng Việt, tiếng Anh, giọng `SYSTEM` và `CUSTOM`. Không gọi tăng âm lượng đơn thuần là “nhấn ngữ điệu” nếu nghe không đúng. | Bảng so sánh A/B với audio, thông số, chi phí và đánh giá nghe mù; xác định mức từ/cụm nào nghe rõ mà vẫn tự nhiên, rõ lời và giữ giọng. |
| P2 — Đưa nhấn mạnh lên web | Cho chọn từ/cụm trực tiếp trên văn bản, mức nhấn có giới hạn, nghe đối chiếu, bỏ/khôi phục; kết nối phương án P1 đạt chất lượng. | Bản demo cùng thao tác cho hai loại giọng; không đánh dấu sai khi sửa văn bản; lưu và nạp lại được cấu hình. |
| P3 — Ngắt nghỉ thủ công | Kiểm tra khoảng nghỉ tự động hiện có rồi thêm vị trí và độ dài nghỉ tùy chọn nếu vẫn cần; thử chia cụm/ghép WAV và nghe chỗ nối. | Audio mặc định/đã chỉnh cùng giọng; đo khoảng nghỉ, xác nhận không mất/lặp từ hoặc tiếng click ở chỗ ghép. |
| P4 — Cao độ theo từ | Thử chỉnh F0 cục bộ sau căn chỉnh hoặc model điều khiển trực tiếp, đặc biệt từ có dấu thanh tiếng Việt. Không coi bản nhấn mạnh P1 là đã hỗ trợ cao độ chính xác. | Ranh giới từ kiểm tra thủ công, đồ thị F0, bài nghe hiểu nghĩa/dấu, so sánh giọng và lỗi âm thanh; nếu không đạt, báo cáo giới hạn. |
| P5 — Tích hợp hoàn chỉnh | Kiểm soát quota/tài nguyên, kiểm thử hai loại giọng và quyền truy cập, cố định phiên bản backend, lưu demo tái chạy. | Bộ test chức năng + kiểm thử nghe trên bản triển khai chốt; tài liệu và mẫu demo tái chạy. |

Chưa gắn ngày cho các mốc vì chưa biết lịch nộp và backend hiện có. `[MISSING: người phụ trách của hai thành viên; lịch học/giảng viên; ngày phải có bản demo]`.

**Tiến độ 01/12/2026:** đã chạy hai ứng viên cục bộ của P1 trên Viterbox và lưu WAV/manifest trong `tmp/prosody-spike/`; chi tiết ở `docs/experiments/prosody-emphasis-local-2026-12-01.md`. Người dùng nhận xét bản `whole` truyền cảm hơn bản tách cụm nhưng “rất thú vị” còn nhẹ; bản chỉnh cục bộ nhấn rõ hơn, song bản kéo chậm bị vỡ tiếng. Tạm dừng hướng tách cụm và kéo giãn; ưu tiên đường bao âm lượng trên audio nguyên câu. Mốc từ do Whisper ước lượng vẫn cần kiểm tra nghe; backend web và giọng `SYSTEM`/`CUSTOM` chưa xác minh, nên P0/P1 chưa đạt điều kiện chuyển sang tích hợp P2.

**Cập nhật 02/12/2026:** bản thử IndexTTS2 tiếng Việt áp vector `happy` lên toàn câu, giữ nguyên một lượt tạo âm thanh, được người dùng chọn hơn bản ghép cụm; trên giọng mẫu công khai thứ hai, người dùng nghe bản `happy` vui và truyền cảm hơn bản thường. Chi tiết và giới hạn ở `docs/experiments/indextts2-vietnamese-local-2026-12-01.md`. Tách công việc tiếp theo thành (1) xác minh điều khiển **cảm xúc toàn câu** với giọng có sẵn và giọng clone thật của web, gồm chất lượng, giấy phép model và tài nguyên chạy; (2) tiếp tục thử **nhấn từ/cụm** như mục tiêu P1. Chỉ đưa chức năng nào đạt kiểm tra nghe và tích hợp vào giao diện với nhãn đúng phạm vi của nó; kết quả toàn câu không chứng minh model điều khiển được một cụm riêng.

**Bản web đầu đang chuẩn bị:** form cho chọn một cụm và mức nhấn, router gửi WAV qua dịch vụ `services/prosody/` trước khi lưu vào R2, `Generation` lưu `prosodySpec`. Kiểm thử mock của router và smoke của dịch vụ đã chạy; migration, cấu hình dịch vụ, và kiểm thử end-to-end qua web thật còn thiếu. Đây là triển khai kỹ thuật đang làm, không thay kết quả đánh giá nghe trên hai loại giọng.

**Mức cao độ cho bản thử tiếp theo:** dùng nhãn **Nhấn nhẹ** cho mức nâng tối đa 1 bán âm và chọn sẵn mức này. Dùng nhãn **Nhấn mạnh** cho mức nâng tối đa 2 bán âm. Giữ bản gốc để nghe đối chiếu. Người dùng thấy mức 1 bán âm có vẻ rõ chữ hơn, còn mức 2 bán âm nghe mạnh hơn. Kiểm tra lại cả hai mức với giọng có sẵn và giọng clone trước khi chọn mặc định cho web chính. [Kết quả nghe thử](experiments/prosody-review-2026-12-02.md#bản-thử-chỉnh-cao-độ-theo-cụm)

**Quyết định ngày 03/12/2026.** Giữ **Nhấn nhẹ (+1 bán âm)** làm mặc định ở bản thử. **Nhấn mạnh (+2 bán âm)** là lựa chọn thủ công. Mức +0,5 bán âm nằm trong bộ nghe đối chiếu. [Bộ nghe thử mức nhẹ](experiments/prosody-review-2026-12-02.md#nghe-thử-mức-nhẹ-trên-vùng-có-cao-độ-cao)

Đã nối hai mức cao độ vào trang tạo giọng và trang chi tiết lịch sử trên nhánh `feat/web-prosody-emphasis`. Web dùng bản phát âm nguyên câu từ backend TTS và gửi WAV đến dịch vụ chỉnh cao độ. Cấu hình `PROSODY_PITCH_ENABLED=true` bật lựa chọn này khi URL và khóa dịch vụ đã được đặt. Kiểm tra cục bộ trên mẫu VieNeu cho thấy mức tăng F0 trung vị lần lượt là +0,98/+1,98 bán âm với giọng có sẵn và +1,00/+2,01 với giọng clone. Cả bốn WAV giữ nguyên số mẫu. Mốc của web lấy từ Whisper và có thể khác mốc CTC trong demo. Luồng chạy web qua Clerk, DB, R2 và backend TTS triển khai vẫn cần cấu hình để kiểm thử. [Cách chạy dịch vụ](../services/prosody/README.md)

## 6. Đánh giá để chứng minh tính năng

- **Đúng ý điều khiển:** đo thời gian im lặng ở vị trí đặt nghỉ, thay đổi nhịp/F0/năng lượng đúng vùng được chọn; đối chiếu với bản mặc định cùng văn bản, cùng giọng và cấu hình sinh.
- **Không phá chất lượng:** nghe mù bản gốc/bản chỉnh để hỏi người nghe có nhận ra điểm nhấn, giọng có còn tự nhiên và dễ hiểu không; kiểm tra từ bị mất/lặp, tiếng click ở chỗ ghép và dấu thanh tiếng Việt.
- **Giữ giọng:** so độ giống giọng tham chiếu trước/sau chỉnh bằng [bài nghe và phép đo đối chiếu giọng](experiments/prosody-review-2026-12-02.md#thử-nghiệm-nên-làm-tiếp). Báo điểm embedding theo thang điểm của mô hình.
- **Chi phí và tốc độ:** ghi thời gian sinh, số lượt gọi model, kích thước WAV, RAM/VRAM và tỷ lệ lỗi; đánh giá riêng giọng có sẵn và giọng tải lên, tiếng Việt và tiếng Anh.
- **Khả năng lặp lại:** lưu văn bản, dấu điều khiển, phiên bản model/adapter, cấu hình, audio baseline và audio đã chỉnh; không đưa mẫu giọng riêng tư vào Git công khai.

`[MISSING: dữ liệu, số câu/người nói/người nghe, thang điểm và ngưỡng chấp nhận có căn cứ]`. Nhóm chốt các mục này trước khi xem kết quả để tránh chọn ngưỡng theo số đã đo.

## 7. Những điều chưa cam kết

- Chưa kết luận Viterbox/Chatterbox trong deployment điều khiển được cao độ từng từ; mã backend đó chưa hiện diện trong repo.
- Không mặc định thẻ biểu cảm của Chatterbox Turbo là lệnh nhấn chính xác, hoặc thông số `exaggeration` là cao độ; upstream mô tả đây là điều khiển biểu cảm/biến thiên ở mức rộng.
- Không coi chỉnh pitch một từ tiếng Việt là thành công nếu làm sai dấu hoặc khiến câu khó hiểu. Nếu nhấn theo từ không đạt nhưng nhấn theo cụm đạt, chỉ công bố mức cụm; nếu cả hai không đạt, ghi lại giới hạn và thử model điều khiển trực tiếp trước khi gọi đây là tính năng hoàn thành.
