package com.example.app.modules.admin;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.servlet.resource.NoResourceFoundException;

@RestControllerAdvice
public class AdminErrors {

  private static final Logger log = LoggerFactory.getLogger("multiendstack");

  /** Client closed the tab / aborted SSE — not a server fault; do not write a body. */
  @ExceptionHandler({ AsyncRequestNotUsableException.class })
  void clientDisconnected(AsyncRequestNotUsableException error) {
    log.debug("客户端已断开：{}", brief(error));
  }

  @ExceptionHandler(AdminException.class)
  ResponseEntity<?> business(AdminException error) {
    // Expected business outcomes (校验 / 权限 / 冲突) — no stack dump.
    if (error.status() >= 500) {
      log.error("错误 · {} [{}]", error.getMessage(), error.code());
    }
    return ResponseEntity.status(error.status()).body(body(error.code(), error.getMessage()));
  }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  ResponseEntity<?> validation(MethodArgumentNotValidException error) {
    var fields = error
      .getBindingResult()
      .getFieldErrors()
      .stream()
      .map(field -> field.getField())
      .distinct()
      .toList();
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("code", "VALIDATION");
    payload.put("message", fields.isEmpty() ? "请检查表单内容" : "请检查表单内容（" + String.join("、", fields) + "）");
    payload.put("fields", fields);
    return ResponseEntity.badRequest().body(payload);
  }

  @ExceptionHandler(HttpMessageNotReadableException.class)
  ResponseEntity<?> unreadable() {
    return ResponseEntity.badRequest()
      .body(body("VALIDATION", "请求内容格式不正确，请检查提交的 JSON"));
  }

  @ExceptionHandler(MissingServletRequestParameterException.class)
  ResponseEntity<?> missingParam(MissingServletRequestParameterException error) {
    return ResponseEntity.badRequest()
      .body(body("VALIDATION", "缺少必要参数：" + error.getParameterName()));
  }

  @ExceptionHandler(MethodArgumentTypeMismatchException.class)
  ResponseEntity<?> typeMismatch(MethodArgumentTypeMismatchException error) {
    String name = error.getName() == null ? "参数" : error.getName();
    return ResponseEntity.badRequest()
      .body(body("VALIDATION", "参数格式不正确：" + name));
  }

  @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
  ResponseEntity<?> methodNotAllowed(HttpRequestMethodNotSupportedException error) {
    String method = error.getMethod() == null ? "该" : error.getMethod();
    return ResponseEntity.status(405)
      .body(body("METHOD_NOT_ALLOWED", "不支持" + method + "请求，请确认接口用法"));
  }

  @ExceptionHandler(NoResourceFoundException.class)
  ResponseEntity<?> notFound() {
    return ResponseEntity.status(404)
      .body(body("NOT_FOUND", "接口不存在，请确认请求路径"));
  }

  @ExceptionHandler(DataIntegrityViolationException.class)
  ResponseEntity<?> conflict() {
    return ResponseEntity.status(409)
      .body(body("CONFLICT", "账号、角色或路径已存在，或该记录仍被引用"));
  }

  @ExceptionHandler(AccessDeniedException.class)
  ResponseEntity<?> denied() {
    return ResponseEntity.status(403)
      .body(body("FORBIDDEN", "没有执行此操作的权限"));
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<?> unexpected(Exception error) {
    if (isClientDisconnect(error)) {
      log.debug("客户端已断开：{}", brief(error));
      return null;
    }
    String detail = brief(error);
    log.error("错误 · 服务内部异常：{}", detail, error);
    return ResponseEntity.status(500)
      .body(body("INTERNAL", "服务暂时不可用，请稍后重试"));
  }

  private static Map<String, String> body(String code, String message) {
    Map<String, String> payload = new LinkedHashMap<>();
    payload.put("code", code);
    payload.put("message", message);
    return payload;
  }

  private static boolean isClientDisconnect(Throwable error) {
    for (Throwable current = error; current != null; current = current.getCause()) {
      if (current instanceof AsyncRequestNotUsableException) return true;
      String name = current.getClass().getName();
      if (name.endsWith("ClientAbortException") || name.endsWith("AsyncRequestNotUsableException")) {
        return true;
      }
      if (current instanceof IOException) {
        String message = current.getMessage();
        if (message != null) {
          String lower = message.toLowerCase();
          if (
            lower.contains("broken pipe") ||
            lower.contains("connection reset") ||
            lower.contains("aborted")
          ) {
            return true;
          }
        }
      }
    }
    return false;
  }

  private static String brief(Throwable error) {
    String type = error.getClass().getSimpleName();
    String message = error.getMessage();
    if (message == null || message.isBlank()) return type;
    String compact = message.replaceAll("\\s+", " ").trim();
    if (compact.length() > 160) compact = compact.substring(0, 157) + "…";
    return type + " · " + compact;
  }
}
