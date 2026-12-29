/*
  מחיקה לצמיתות של כל הבניינים, חוץ מבניין אחד.

  1. לגבות את ה-DB (ראו הפקודה בשלב 0).
  2. למלא את @KeepBuildingId ואת @MyEmail.
  3. להריץ עם @Execute = 0: מציג מה יימחק ומבטל הכל.
  4. רק אם הרשימות נכונות: לשנות ל-@Execute = 1 ולהריץ שוב.

  שלב 0 - להריץ בנפרד (הקובץ נשמר בתיקיית הגיבויים של SQL Server):
     DECLARE @db sysname = DB_NAME();
     BACKUP DATABASE @db TO DISK = N'vaad_before_cleanup.bak' WITH COPY_ONLY, INIT, CHECKSUM;

  לאיתור מספר הבניין שלך:
     SELECT b.BuildingID, b.City, b.Address, b.AddressNumber, b.CreateDate, b.IsDeleted
     FROM Buildings b ORDER BY b.BuildingID;
*/
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;

DECLARE @KeepBuildingId int           = 1;     -- <<< מספר הבניין שנשאר
DECLARE @MyEmail        nvarchar(256) = N'';   -- <<< האימייל שלך (חייב להיות משויך לבניין שנשאר)
DECLARE @Execute        bit           = 0;     -- 0 = תצוגה מקדימה בלבד, 1 = מחיקה לצמיתות

/* ---------- בדיקות בטיחות ---------- */
IF @KeepBuildingId IS NULL OR NOT EXISTS (SELECT 1 FROM Buildings WHERE BuildingID = @KeepBuildingId AND IsDeleted = 0)
    THROW 50001, N'@KeepBuildingId חסר, או שאין בניין פעיל עם המספר הזה. לא נמחק דבר.', 1;
IF NOT EXISTS (SELECT 1 FROM Users u JOIN UserBuildings ub ON ub.UserID = u.UserID
               WHERE u.Email = @MyEmail AND u.IsDeleted = 0 AND ub.BuildingID = @KeepBuildingId AND ub.IsDeleted = 0)
    THROW 50002, N'@MyEmail לא משויך לבניין שנשאר. ייתכן שמספר הבניין שגוי. לא נמחק דבר.', 1;

DROP TABLE IF EXISTS #B, #A, #U, #Log;
CREATE TABLE #B (Id int PRIMARY KEY);
CREATE TABLE #A (Id int PRIMARY KEY);
CREATE TABLE #U (Id int PRIMARY KEY);
CREATE TABLE #Log (N int IDENTITY, TableName sysname, DeletedRows int);

BEGIN TRY
    BEGIN TRANSACTION;

    INSERT #B SELECT BuildingID FROM Buildings WHERE BuildingID <> @KeepBuildingId;
    INSERT #A SELECT ApartmentID FROM Apartments WHERE BuildingID IN (SELECT Id FROM #B);

    -- מועמדים למחיקה: משתמשים של הבניינים הנמחקים בלבד. מי שלא משויך לשום בניין לא נכלל.
    INSERT #U
    SELECT u.UserID FROM Users u
    WHERE u.Email <> @MyEmail
      AND (EXISTS (SELECT 1 FROM UserBuildings  x WHERE x.UserID = u.UserID AND x.BuildingID IN (SELECT Id FROM #B))
        OR EXISTS (SELECT 1 FROM UserApartments x WHERE x.UserID = u.UserID AND x.BuildingID IN (SELECT Id FROM #B)))
      AND NOT EXISTS (SELECT 1 FROM UserBuildings  x WHERE x.UserID = u.UserID AND x.BuildingID = @KeepBuildingId)
      AND NOT EXISTS (SELECT 1 FROM UserApartments x WHERE x.UserID = u.UserID AND x.BuildingID = @KeepBuildingId);

    SELECT b.BuildingID AS [בניין שיימחק], b.City, b.Address, b.AddressNumber, b.CreateDate, b.IsDeleted,
           (SELECT COUNT(*) FROM Apartments a WHERE a.BuildingID = b.BuildingID) AS Apartments,
           (SELECT COUNT(*) FROM Payments p JOIN Apartments a ON a.ApartmentID = p.ApartmentID WHERE a.BuildingID = b.BuildingID) AS Payments
    FROM Buildings b JOIN #B ON #B.Id = b.BuildingID ORDER BY b.BuildingID;

    /* ---------- תשלומים וגביות ---------- */
    IF OBJECT_ID('PaymentChecks') IS NOT NULL
    BEGIN DELETE FROM PaymentChecks WHERE ApartmentID IN (SELECT Id FROM #A); INSERT #Log VALUES ('PaymentChecks', @@ROWCOUNT); END
    DELETE FROM Payments WHERE ApartmentID IN (SELECT Id FROM #A); INSERT #Log VALUES ('Payments', @@ROWCOUNT);
    IF OBJECT_ID('OneTimeCollections') IS NOT NULL
    BEGIN DELETE FROM OneTimeCollections WHERE BuildingID IN (SELECT Id FROM #B); INSERT #Log VALUES ('OneTimeCollections', @@ROWCOUNT); END -- OneTimeCharges נמחקים איתו
    DELETE FROM PaymentApps   WHERE BuildingID IN (SELECT Id FROM #B); INSERT #Log VALUES ('PaymentApps', @@ROWCOUNT);
    DELETE FROM Subscriptions WHERE BuildingID IN (SELECT Id FROM #B); INSERT #Log VALUES ('Subscriptions', @@ROWCOUNT);
    IF OBJECT_ID('SubscriptionMonthRequests') IS NOT NULL
    BEGIN DELETE FROM SubscriptionMonthRequests WHERE BuildingId IN (SELECT Id FROM #B); INSERT #Log VALUES ('SubscriptionMonthRequests', @@ROWCOUNT); END

    /* ---------- אסיפות ואירועים ---------- */
    IF OBJECT_ID('Meetings') IS NOT NULL
    BEGIN DELETE FROM Meetings WHERE BuildingID IN (SELECT Id FROM #B); INSERT #Log VALUES ('Meetings', @@ROWCOUNT); END -- כולל סעיפים, הצבעות, ייפויי כוח והחלטות
    IF OBJECT_ID('EventApprovals') IS NOT NULL
    BEGIN DELETE FROM EventApprovals WHERE BuildingId IN (SELECT Id FROM #B); INSERT #Log VALUES ('EventApprovals', @@ROWCOUNT); END
    IF OBJECT_ID('Events') IS NOT NULL
    BEGIN DELETE FROM Events WHERE BuildingID IN (SELECT Id FROM #B); INSERT #Log VALUES ('Events', @@ROWCOUNT); END

    /* ---------- הודעות, קריאות ומשימות ---------- */
    DELETE a FROM VaadsMessageAnswers a WHERE EXISTS (SELECT 1 FROM VaadsMessages m WHERE m.Id IN (a.MessageID, a.VaadsMessagesId) AND m.BuildingID IN (SELECT Id FROM #B));
    INSERT #Log VALUES ('VaadsMessageAnswers', @@ROWCOUNT);
    DELETE r FROM UserMessageReadStatus r JOIN VaadsMessages m ON m.Id = r.MessageId WHERE m.BuildingID IN (SELECT Id FROM #B);
    INSERT #Log VALUES ('UserMessageReadStatus', @@ROWCOUNT);
    DELETE FROM VaadsMessages WHERE BuildingID IN (SELECT Id FROM #B); INSERT #Log VALUES ('VaadsMessages', @@ROWCOUNT);
    DELETE FROM VaadMessages  WHERE BuildingId IN (SELECT Id FROM #B); INSERT #Log VALUES ('VaadMessages', @@ROWCOUNT);
    DELETE FROM Announcements WHERE BuildingID IN (SELECT Id FROM #B); INSERT #Log VALUES ('Announcements', @@ROWCOUNT);
    IF OBJECT_ID('ServiceCalls') IS NOT NULL
    BEGIN DELETE FROM ServiceCalls WHERE BuildingID IN (SELECT Id FROM #B); INSERT #Log VALUES ('ServiceCalls', @@ROWCOUNT); END -- כולל תגובות
    DELETE FROM Issues WHERE BuildingId IN (SELECT Id FROM #B); INSERT #Log VALUES ('Issues', @@ROWCOUNT);
    DELETE FROM Tasks  WHERE BuildingID IN (SELECT Id FROM #B); INSERT #Log VALUES ('Tasks', @@ROWCOUNT);

    /* ---------- שאר נתוני הבניין ---------- */
    DELETE FROM ElectricVehicleConsumptions WHERE BuildingID IN (SELECT Id FROM #B); INSERT #Log VALUES ('ElectricVehicleConsumptions', @@ROWCOUNT);
    DELETE FROM Expenses            WHERE BuildingID IN (SELECT Id FROM #B); INSERT #Log VALUES ('Expenses', @@ROWCOUNT);
    DELETE FROM MonthlyFees         WHERE BuildingID IN (SELECT Id FROM #B); INSERT #Log VALUES ('MonthlyFees', @@ROWCOUNT);
    DELETE FROM BuildingPayments    WHERE BuildingId IN (SELECT Id FROM #B); INSERT #Log VALUES ('BuildingPayments', @@ROWCOUNT);
    DELETE FROM Banks               WHERE BuildingID IN (SELECT Id FROM #B); INSERT #Log VALUES ('Banks', @@ROWCOUNT);
    DELETE FROM PersonalInformation WHERE BuildingID IN (SELECT Id FROM #B); INSERT #Log VALUES ('PersonalInformation', @@ROWCOUNT);
    IF OBJECT_ID('building_insurances') IS NOT NULL
    BEGIN DELETE FROM building_insurances WHERE building_id IN (SELECT Id FROM #B); INSERT #Log VALUES ('building_insurances', @@ROWCOUNT); END

    /* ---------- דיירים, דירות ובניינים ---------- */
    DELETE FROM UserApartments WHERE BuildingID IN (SELECT Id FROM #B) OR (BuildingID IS NULL AND ApartmentID IN (SELECT Id FROM #A));
    INSERT #Log VALUES ('UserApartments', @@ROWCOUNT);
    DELETE FROM UserBuildings       WHERE BuildingID  IN (SELECT Id FROM #B); INSERT #Log VALUES ('UserBuildings', @@ROWCOUNT);
    DELETE FROM MaintenanceRequests WHERE ApartmentID IN (SELECT Id FROM #A); INSERT #Log VALUES ('MaintenanceRequests', @@ROWCOUNT);
    DELETE FROM Apartments          WHERE BuildingID  IN (SELECT Id FROM #B); INSERT #Log VALUES ('Apartments', @@ROWCOUNT);

    -- חברת ניהול שהבניין שנשאר משתמש בה עוברת אליו במקום להימחק
    UPDATE ManagementCompanys SET BuildingID = @KeepBuildingId
    WHERE BuildingID IN (SELECT Id FROM #B)
      AND ManagementCompanyID = (SELECT ManagementCompanyID FROM Buildings WHERE BuildingID = @KeepBuildingId);
    UPDATE Buildings SET ManagementCompanyID = NULL WHERE BuildingID IN (SELECT Id FROM #B);
    DELETE FROM ManagementCompanys WHERE BuildingID IN (SELECT Id FROM #B); INSERT #Log VALUES ('ManagementCompanys', @@ROWCOUNT);
    DELETE FROM Buildings          WHERE BuildingID IN (SELECT Id FROM #B); INSERT #Log VALUES ('Buildings', @@ROWCOUNT);

    /* ---------- משתמשים ---------- */
    -- מי שעדיין מופיע ברשומה כלשהי שנשארה (למשל הודעה או קריאה בבניין שלך) לא נמחק
    DECLARE @sql nvarchar(max) = N'';
    SELECT @sql += N'DELETE FROM #U WHERE Id IN (SELECT ' + QUOTENAME(c.name) + N' FROM ' + QUOTENAME(OBJECT_SCHEMA_NAME(k.parent_object_id)) + N'.' + QUOTENAME(OBJECT_NAME(k.parent_object_id)) + N' WHERE ' + QUOTENAME(c.name) + N' IS NOT NULL);'
    FROM sys.foreign_key_columns k
    JOIN sys.columns c ON c.object_id = k.parent_object_id AND c.column_id = k.parent_column_id
    WHERE k.referenced_object_id = OBJECT_ID('Users') AND k.parent_object_id <> OBJECT_ID('Notifications');
    EXEC sys.sp_executesql @sql;

    SELECT u.UserID AS [משתמש שיימחק], u.FullName, u.Email, u.Phone FROM Users u JOIN #U ON #U.Id = u.UserID ORDER BY u.UserID;

    IF OBJECT_ID('SiteVisitors') IS NOT NULL
        UPDATE SiteVisitors SET UserId = NULL WHERE UserId IN (SELECT Id FROM #U);
    IF OBJECT_ID('AuditLogs') IS NOT NULL
    BEGIN
        DELETE FROM AuditLogs WHERE BuildingID IN (SELECT Id FROM #B)
            OR (EntityType = 'Users'    AND EntityId IN (SELECT CONVERT(varchar(20), Id) FROM #U))
            OR (EntityType = 'Building' AND EntityId IN (SELECT CONVERT(varchar(20), Id) FROM #B));
        INSERT #Log VALUES ('AuditLogs', @@ROWCOUNT);
    END
    DELETE FROM EmailVerificationCodes WHERE Email IN (SELECT u.Email FROM Users u JOIN #U ON #U.Id = u.UserID); INSERT #Log VALUES ('EmailVerificationCodes', @@ROWCOUNT);
    DELETE FROM TempUserRegistrations  WHERE Email IN (SELECT u.Email FROM Users u JOIN #U ON #U.Id = u.UserID); INSERT #Log VALUES ('TempUserRegistrations', @@ROWCOUNT);
    DELETE FROM Notifications WHERE UserID IN (SELECT Id FROM #U); INSERT #Log VALUES ('Notifications', @@ROWCOUNT);
    DELETE FROM Users         WHERE UserID IN (SELECT Id FROM #U); INSERT #Log VALUES ('Users', @@ROWCOUNT);

    /* ---------- סיכום ---------- */
    SELECT TableName AS [טבלה], DeletedRows AS [שורות שנמחקות] FROM #Log WHERE DeletedRows > 0 ORDER BY N;
    SELECT u.UserID AS [משתמש שנשאר], u.FullName, u.Email, u.IsDeleted,
           CASE WHEN EXISTS (SELECT 1 FROM UserBuildings x WHERE x.UserID = u.UserID) THEN N'משויך לבניין שנשאר' ELSE N'בלי בניין - לבדוק' END AS [מצב]
    FROM Users u ORDER BY [מצב], u.UserID;

    IF (SELECT COUNT(*) FROM Buildings) <> 1 OR NOT EXISTS (SELECT 1 FROM Buildings WHERE BuildingID = @KeepBuildingId)
        THROW 50003, N'הבניין שנשאר לא נמצא אחרי המחיקה. הכל בוטל.', 1;

    IF @Execute = 1
    BEGIN
        COMMIT TRANSACTION;
        SELECT N'בוצע: הנתונים נמחקו לצמיתות.' AS [תוצאה];
    END
    ELSE
    BEGIN
        ROLLBACK TRANSACTION;
        SELECT N'תצוגה מקדימה בלבד: לא נמחק דבר. למחיקה יש לשנות ל-@Execute = 1.' AS [תוצאה];
    END
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;  -- הכל בוטל, ה-DB לא השתנה
END CATCH;
