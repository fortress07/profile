/* ctf/index.js - Danh sách cuộc thi. Đây là chỗ DUY NHẤT phải sửa khi có giải mới.

   Thêm một cuộc thi: chép ảnh vào thư mục ctf/, thêm một khối vào danh sách bên dưới, rồi chạy
       node tools/cve.mjs check
   Cờ trên thành, băng cờ ở trang chủ, dòng trong Hành trình và console đều tự cập nhật theo.
   Khối nào đứng trên thì hiện trước. Trang Hành trình thì tự xếp theo ngày.

   Bắt buộc:
     id        mã ngắn, không dấu, không cách. Mở thẳng được bằng địa chỉ #/<id>
     date      ngày chung kết, dạng năm-tháng-ngày
     name      tên cuộc thi, càng ngắn càng tốt
     team      tên đội
     prize     nhat | nhi | ba | kk          (màu cờ và tên giải tự ra theo đây)
     rounds    các vòng đã thi: { name, role, date, where, format, side, result }. Vòng nào không có hạng riêng thì bỏ result
                 role    vai trò trong đội
                 side    attack | defense     (vai trò tấn công thì đỏ, phòng thủ thì xanh)
                 format  jeopardy | ad        (ad = Attack-Defense)
                 cat     web | pwn | reverse | crypto | forensic | ai   (mảng đảm nhận ở vòng jeopardy)
   Không bắt buộc:
     major     true cho cuộc thi lớn: cờ to hơn và viền vàng, tên cuộc thi là dòng chữ lớn nhất. Đặt ở đầu danh sách thì thành băng cờ chính, đứng giữa
     crowd     quy mô: [số đội dự vòng đầu, số đội vào vòng cuối cùng bảng, hạng của đội mình ở vòng cuối], vẽ thành hình chấm, mỗi chấm một đội
     flag      chữ in trên lá cờ, bỏ trống thì lấy name
     full      tên đầy đủ      group  bảng đấu      extra  giải phụ      note  quy mô, cách thi
     photos    [ [tên file ảnh, chú thích, điểm giữ lại khi cắt khung], … ]   ảnh đầu là ảnh chính
     links     [ [tên nguồn, địa chỉ], … ]

   Chữ nào cần hai thứ tiếng thì viết ["tiếng Việt", "tiếng Anh"]. */
window.CONTESTS = [
  {
    id: "csc-2026", date: "2026-10-16", major: true,
    name: "CSC 2026",
    full: ["Cuộc thi Sinh viên An ninh mạng", "Cybersecurity Student Contest"],
    team: "FJSx666", prize: "kk", group: ["Bảng A", "Division A"],
    rounds: [
      { name: ["Sơ khảo", "Preliminary"], date: "2026-09-25", where: ["Trực tuyến", "Online"], format: "jeopardy", cat: "reverse", role: "Reverse Engineering", side: "attack", result: "Top 9" },
      { name: ["Chung khảo", "Final"], date: "2026-10-16", where: ["Hà Nội", "Hanoi"], format: "ad", role: ["Cấu hình WAF pfSense", "pfSense WAF configuration"], side: "defense", result: "Top 11" }
    ],
    crowd: [334, 19, 11],
    note: ["Hiệp hội An ninh mạng quốc gia tổ chức, 40 đội đến từ các nước ASEAN khác. Bảng A dành cho đội đại diện các trường có kết quả sơ khảo cao nhất.", "Organised by Vietnam's National Cybersecurity Association, with 40 teams from other ASEAN countries. Division A is for teams representing the schools with the best preliminary results."],
    photos: [
      ["csc-2026.jpg", ["Bảng trao giải Khuyến khích Bảng A và huy chương Finalist", "The Division A consolation prize board and the finalist medal"], "58% 60%"],
      ["csc-2026-bang-a.jpg", ["Danh sách vào Bảng A, FJSx666 ở dòng thứ 9", "The Division A list, with FJSx666 on line 9"]]
    ],
    links: [
      ["VOV", "https://vov.vn/xa-hoi/hoc-vien-buu-chinh-vien-thong-2-nam-lien-tiep-gianh-cup-sinh-vien-an-ninh-mang-post1342010.vov"],
      ["Sài Gòn Giải Phóng", "https://www.sggp.org.vn/ton-vinh-san-pham-an-ninh-mang-cua-sinh-vien-post876958.html"],
      ["VietnamPlus", "https://www.vietnamplus.vn/67-doi-tuyen-tranh-tai-bao-ve-ha-tang-so-trong-ky-nguyen-ai-post1142287.vnp"]
    ]
  },
  {
    id: "ctf-hcmute-2026", date: "2026-09-12",
    name: "CTF HCM-UTE 2026", flag: "CTF HCM-UTE",
    full: ["Cuộc thi Sinh viên với An toàn thông tin", "The student information security contest at HCM-UTE"],
    team: "XnxploitReborn", prize: "nhat", extra: ["The Leading Star Award"],
    rounds: [
      { name: ["Chung kết", "Final"], date: "2026-09-12", where: ["TP. Hồ Chí Minh", "Ho Chi Minh City"], role: "Web Exploitation", side: "attack" }
    ],
    photos: [["ctf-hcmute-2026.jpg", ["Trao giải Nhất CTF HCM-UTE 2026", "First prize at CTF HCM-UTE 2026"], "50% 40%"]],
    links: [["Khoa CNTT HCM-UTE", "https://fit.hcmute.edu.vn/bai-viet/cuoc-thi-sinh-vien-voi-an-toan-thong-tin-ctf-hcm-ute-2026"]]
  },
  {
    id: "f-hacker-2026", date: "2026-11-29",
    name: "F-Hacker 2026", flag: "F-Hacker",
    full: ["Thử thách an toàn số trong thời đại AI", "Digital safety challenge in the age of AI"],
    team: "HCMUTE.Fjshing", prize: "kk", group: ["Bảng C", "Division C"],
    rounds: [
      { name: ["Chung kết", "Final"], date: "2026-11-29", where: ["Cần Thơ", "Can Tho"], format: "ad", role: ["Tấn công", "Attack"], side: "attack", result: ["8405 điểm", "8405 points"] }
    ],
    note: ["Bảng C dành cho sinh viên chuyên ngành An toàn thông tin: 18 đội, 10 lượt thi trong 3 giờ.", "Division C is for information security majors: 18 teams, 10 rounds in 3 hours."],
    photos: [
      ["f-hacker-2026.jpg", ["Lễ trao giải F-Hacker 2026 tại Cần Thơ", "The F-Hacker 2026 award ceremony in Can Tho"], "50% 62%"],
      ["f-hacker-2026-ket-qua.jpg", ["Màn hình công bố kết quả: HCMUTE.Fjshing, giải Khuyến khích", "The results screen: HCMUTE.Fjshing, consolation prize"]]
    ],
    links: [
      ["Công an TP Cần Thơ", "https://congan.cantho.gov.vn/tin-tuc-su-kien/cong-an-thanh-pho-can-tho-cung-the-he-tre-xay-dung-la-chan-an-toan-tren-khong-gian-mang-12376.html"],
      ["Giáo dục và Thời đại", "https://giaoducthoidai.vn/550-hoc-sinh-sinh-vien-tranh-tai-tai-cuoc-thi-an-toan-so-f-hacker-2026-post801224.html"]
    ]
  }
];
